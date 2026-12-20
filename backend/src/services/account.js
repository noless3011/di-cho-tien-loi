// UserService: đăng ký, xác thực, phiên đăng nhập, hồ sơ và nhóm gia đình.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query, one, insert, update, tx } from '../db/index.js';
import { fail, ok, audit, loadActor, isBlank, str, norm, notify, intId } from '../lib/core.js';
import { sendOtpMail } from '../lib/mailer.js';
import { userJson, groupJson } from './views.js';

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const passwordOk = (p) => typeof p === 'string' && p.length >= 6 && p.length <= 20;
const nameOk = (n) => typeof n === 'string' && n.trim().length >= 4 && n.trim().length <= 29;
const usernameOk = (u) => typeof u === 'string' && /^[\p{L}\p{N}_.]{4,14}$/u.test(u.trim());
const LANGS = ['vi', 'en'];

const findByEmail = (email) => one('SELECT * FROM users WHERE lower(email) = lower($1)', [String(email).trim()]);
const findByUsername = (username) => one('SELECT * FROM users WHERE lower(username) = lower($1)', [String(username).trim()]);

// ======================= Phiên đăng nhập =======================
export function signAccessToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.system_role }, config.jwtSecret, { expiresIn: config.accessTokenTtlSec });
}

async function issueSession(user) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await insert('auth_sessions', {
    user_id: user.id,
    refresh_token_hash: sha256(refreshToken),
    expires_at: new Date(Date.now() + config.refreshTokenTtlDays * 86400000),
  });
  return { accessToken: signAccessToken(user), refreshToken };
}

/** Xác thực Bearer token -> userId. Mã 00006 (thiếu), 00011 (hết hạn, ứng dụng sẽ tự làm mới), 00012 (sai). */
export function verifyAccessToken(token) {
  if (!token) fail(401, '00006', 'Truy cập bị từ chối. Không có token được cung cấp.');
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return Number(p.sub);
  } catch (e) {
    if (e.name === 'TokenExpiredError') fail(401, '00011', 'Phiên của bạn đã hết hạn, vui lòng đăng nhập lại.');
    fail(401, '00012', 'Token không hợp lệ. Token có thể đã hết hạn.');
  }
}

// ======================= Mã OTP =======================
async function createOtp(user, purpose) {
  await query(`UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [user.id, purpose]);
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const token = crypto.randomBytes(24).toString('base64url');
  await insert('email_verifications', {
    user_id: user.id,
    purpose,
    code_hash: sha256(`${token}:${code}`),
    token_hash: sha256(token),
    expires_at: new Date(Date.now() + config.otpTtlMin * 60000),
  });
  await sendOtpMail(user.email, code, purpose);
  return token;
}

/** Kiểm tra mã OTP gắn với token; tối đa otpMaxAttempts lần thử. Trả về user_id. */
async function consumeOtp(token, code, purpose, codes) {
  if (isBlank(code)) fail(400, codes.missing, 'Vui lòng gửi một mã xác nhận.');
  const v = await one(
    `SELECT * FROM email_verifications WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()`,
    [sha256(token ?? ''), purpose],
  );
  if (!v || v.attempt_count >= config.otpMaxAttempts) fail(400, codes.expired, 'Mã đã hết hạn hoặc không hợp lệ, vui lòng yêu cầu gửi lại mã.');
  if (v.code_hash !== sha256(`${token}:${String(code).trim()}`)) {
    await query('UPDATE email_verifications SET attempt_count = attempt_count + 1 WHERE id = $1', [v.id]);
    fail(400, codes.wrong, 'Mã bạn nhập không khớp với mã chúng tôi đã gửi đến email của bạn. Vui lòng kiểm tra lại.');
  }
  await query('UPDATE email_verifications SET used_at = now() WHERE id = $1', [v.id]);
  return v.user_id;
}

// ======================= Đăng ký / xác minh =======================
export async function register(body) {
  const email = str(body.email);
  const name = str(body.name) ?? str(body.username);
  const username = str(body.username);
  if (!email || isBlank(body.password) || !name) fail(400, '00025', 'Vui lòng cung cấp tất cả các trường bắt buộc!');
  if (!EMAIL_RE.test(email)) fail(400, '00026', 'Vui lòng cung cấp một địa chỉ email hợp lệ!');
  if (!passwordOk(body.password)) fail(400, '00027', 'Vui lòng cung cấp mật khẩu dài từ 6 đến 20 ký tự.');
  if (!nameOk(name)) fail(400, '00028', 'Vui lòng cung cấp một tên dài hơn 3 ký tự và ngắn hơn 30 ký tự.');
  if (username && !usernameOk(username)) fail(400, '00081', 'Tên người dùng dài 4 đến 14 ký tự, chỉ gồm chữ, số, dấu chấm hoặc gạch dưới.');
  if (await findByEmail(email)) fail(409, '00032', 'Một tài khoản với địa chỉ email này đã tồn tại.');
  if (username && (await findByUsername(username))) fail(409, '00084', 'Đã có một người dùng với tên người dùng này, vui lòng nhập tên khác.');

  return tx(async () => {
    const user = await insert('users', {
      email,
      password_hash: await bcrypt.hash(String(body.password), config.bcryptRounds),
      name,
      username,
      language: LANGS.includes(body.language) ? body.language : 'vi',
      timezone: str(body.timezone) || 'Asia/Ho_Chi_Minh',
      device_id: str(body.deviceId),
    });
    await audit(user, 'user.register', 'user', user.id);
    const confirmToken = await createOtp(user, 'verify');
    return ok('00035', 'Bạn đã đăng ký thành công. Mã xác minh đã được gửi đến email của bạn.', { confirmToken }, 201);
  });
}

export async function sendVerificationCode(body) {
  if (isBlank(body.email)) fail(400, '00005', 'Vui lòng cung cấp đầy đủ thông tin để gửi mã.');
  const user = await findByEmail(body.email);
  if (!user) fail(404, '00036', 'Không tìm thấy tài khoản với địa chỉ email này.');
  if (user.email_verified_at) return ok('00058', 'Địa chỉ email của bạn đã được xác minh.', { confirmToken: null });
  return ok('00048', 'Mã đã được gửi đến email của bạn thành công.', { confirmToken: await createOtp(user, 'verify') });
}

export async function verifyEmail(body) {
  const userId = await consumeOtp(body.token, body.code, 'verify', { missing: '00053', expired: '00055', wrong: '00054' });
  await query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [userId]);
  await audit({ id: userId }, 'user.verify_email', 'user', userId);
  return ok('00058', 'Địa chỉ email của bạn đã được xác minh thành công.');
}

// ======================= Quên mật khẩu =======================
export async function sendPasswordResetCode(body) {
  if (isBlank(body.email)) fail(400, '00005', 'Vui lòng cung cấp đầy đủ thông tin để gửi mã.');
  const user = await findByEmail(body.email);
  if (!user) fail(404, '00036', 'Không tìm thấy tài khoản với địa chỉ email này.');
  return ok('00048', 'Mã đã được gửi đến email của bạn thành công.', { confirmToken: await createOtp(user, 'reset') });
}

export async function verifyPasswordResetCode(body) {
  const userId = await consumeOtp(body.token, body.code, 'reset', { missing: '00053', expired: '00055', wrong: '00054' });
  const user = await one('SELECT * FROM users WHERE id = $1', [userId]);
  // Mã hợp lệ -> phát token một lần dùng cho bước đặt mật khẩu mới (không gửi email).
  const resetToken = crypto.randomBytes(24).toString('base64url');
  await insert('email_verifications', {
    user_id: user.id,
    purpose: 'reset_confirmed',
    code_hash: sha256(crypto.randomBytes(16)),
    token_hash: sha256(resetToken),
    expires_at: new Date(Date.now() + config.otpTtlMin * 60000),
  });
  return ok('00058', 'Mã hợp lệ, vui lòng nhập mật khẩu mới.', { resetToken });
}

export async function resetPassword(body) {
  if (!passwordOk(body.newPassword)) fail(400, '00066', 'Vui lòng cung cấp một mật khẩu dài từ 6 đến 20 ký tự.');
  const v = await one(
    `SELECT v.*, u.email FROM email_verifications v JOIN users u ON u.id = v.user_id
      WHERE v.token_hash = $1 AND v.purpose = 'reset_confirmed' AND v.used_at IS NULL AND v.expires_at > now()`,
    [sha256(body.token ?? '')],
  );
  if (!v || (body.email && norm(v.email) !== norm(body.email))) fail(400, '00055', 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
  await tx(async () => {
    await query('UPDATE email_verifications SET used_at = now() WHERE id = $1', [v.id]);
    await query('UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [
      v.user_id,
      await bcrypt.hash(String(body.newPassword), config.bcryptRounds),
    ]);
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [v.user_id]);
    await audit({ id: v.user_id }, 'user.reset_password', 'user', v.user_id);
  });
  return ok('00068', 'Mật khẩu mới đã được tạo thành công.');
}

// ======================= Đăng nhập / phiên =======================
export async function login(body) {
  const key = str(body.email);
  if (!key || isBlank(body.password)) fail(400, '00038', 'Vui lòng cung cấp tất cả các trường bắt buộc!');
  if (key.includes('@') && !EMAIL_RE.test(key)) fail(400, '00039', 'Vui lòng cung cấp một địa chỉ email hợp lệ!');
  // Cho phép đăng nhập bằng email hoặc tên người dùng.
  const u = key.includes('@') ? await findByEmail(key) : await findByUsername(key);
  if (!u || !(await bcrypt.compare(String(body.password), u.password_hash))) fail(401, '00045', 'Bạn đã nhập một email hoặc mật khẩu không hợp lệ.');
  if (!u.is_active) fail(403, '00043', 'Tài khoản của bạn đã bị khóa, vui lòng liên hệ quản trị viên.');
  if (!u.email_verified_at) fail(401, '00044', 'Email của bạn chưa được xác minh, vui lòng xác minh email của bạn.');
  if (str(body.deviceId)) await update('users', u.id, { device_id: str(body.deviceId) });
  const tokens = await issueSession(u);
  await audit(u, 'user.login', 'user', u.id);
  return ok('00047', 'Bạn đã đăng nhập thành công.', { ...tokens, user: userJson(await loadActor(u.id)) });
}

/** Refresh token dùng một lần: phiên cũ bị thu hồi, phiên mới được cấp (rotation). */
export async function refreshToken(body) {
  if (isBlank(body.refreshToken)) fail(400, '00059', 'Vui lòng cung cấp token làm mới.');
  const s = await one('SELECT * FROM auth_sessions WHERE refresh_token_hash = $1', [sha256(body.refreshToken)]);
  if (!s) fail(401, '00063', 'Không thể xác minh token, vui lòng đăng nhập.');
  if (s.revoked_at) {
    // Token đã dùng bị gửi lại -> có thể bị đánh cắp: thu hồi toàn bộ phiên của người dùng.
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [s.user_id]);
    fail(401, '00061', 'Token được cung cấp không khớp với người dùng, vui lòng đăng nhập.');
  }
  if (new Date(s.expires_at) < new Date()) fail(401, '00062', 'Token đã hết hạn, vui lòng đăng nhập.');
  const user = await one('SELECT * FROM users WHERE id = $1', [s.user_id]);
  if (!user || !user.is_active) fail(401, '00063', 'Không thể xác minh token, vui lòng đăng nhập.');
  return tx(async () => {
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE id = $1', [s.id]);
    return ok('00065', 'Token đã được làm mới thành công.', await issueSession(user));
  });
}

export async function logout(body) {
  if (!isBlank(body.refreshToken)) {
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL', [sha256(body.refreshToken)]);
  }
  return ok('00050', 'Đăng xuất thành công.');
}

// ======================= Hồ sơ =======================
export const getMe = async (actor) => ok('00089', 'Thông tin người dùng đã được lấy thành công.', { user: userJson(actor) });

export async function updateProfile(actor, body, imageUrl) {
  const patch = {};
  if (!isBlank(body.name)) {
    if (!nameOk(body.name)) fail(400, '00077', 'Vui lòng cung cấp một tên dài hơn 3 ký tự và ngắn hơn 30 ký tự.');
    patch.name = body.name.trim();
  }
  if (!isBlank(body.username) && norm(body.username) !== norm(actor.username)) {
    if (!usernameOk(body.username)) fail(400, '00081', 'Vui lòng cung cấp một tên người dùng dài hơn 3 ký tự và ngắn hơn 15 ký tự.');
    const taken = await findByUsername(body.username);
    if (taken && taken.id !== actor.id) fail(409, '00084', 'Đã có một người dùng với tên người dùng này, vui lòng nhập tên khác.');
    patch.username = body.username.trim();
  }
  if (!isBlank(body.language)) {
    if (!LANGS.includes(body.language)) fail(400, '00079', 'Các tùy chọn ngôn ngữ hợp lệ: vi, en.');
    patch.language = body.language;
  }
  if (!isBlank(body.timezone)) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: body.timezone });
    } catch {
      fail(400, '00079', 'Múi giờ không hợp lệ.');
    }
    patch.timezone = body.timezone;
  }
  if (imageUrl) patch.image_url = imageUrl;
  await update('users', actor.id, patch);
  await audit(actor, 'user.update', 'user', actor.id, { fields: Object.keys(patch) });
  return ok('00086', 'Thông tin hồ sơ của bạn đã được thay đổi thành công.', { user: userJson(await loadActor(actor.id)) });
}

export async function changePassword(actor, body) {
  if (!passwordOk(body.oldPassword) || !passwordOk(body.newPassword))
    fail(400, '00069', 'Vui lòng cung cấp mật khẩu cũ và mới dài từ 6 đến 20 ký tự.');
  if (!(await bcrypt.compare(String(body.oldPassword), actor.password_hash)))
    fail(400, '00072', 'Mật khẩu cũ của bạn không khớp với mật khẩu bạn nhập, vui lòng nhập mật khẩu đúng.');
  if (body.oldPassword === body.newPassword) fail(400, '00073', 'Mật khẩu mới của bạn không nên giống với mật khẩu cũ, vui lòng thử một mật khẩu khác.');
  await update('users', actor.id, { password_hash: await bcrypt.hash(String(body.newPassword), config.bcryptRounds) });
  await audit(actor, 'user.change_password', 'user', actor.id);
  return ok('00076', 'Mật khẩu của bạn đã được thay đổi thành công.');
}

export async function deleteAccount(actor) {
  const others = actor.group_id
    ? (await query('SELECT count(*)::int n FROM group_members WHERE group_id = $1 AND user_id <> $2', [actor.group_id, actor.id]))[0].n
    : 0;
  if (actor.group_role === 'admin' && others > 0) fail(400, '00501', 'Hãy chuyển quyền trưởng nhóm cho thành viên khác trước khi xóa tài khoản.');
  await tx(async () => {
    await audit(actor, 'user.delete', 'user', actor.id, { email: actor.email });
    if (actor.group_id && others === 0) await query('DELETE FROM groups WHERE id = $1', [actor.group_id]); // nhóm chỉ còn mình    // Hội thoại, tin nhắn, hành động AI bị xóa theo; audit_logs giữ lại với actor_user_id = NULL.
    await query('DELETE FROM users WHERE id = $1', [actor.id]);
  });
  return ok('00092', 'Tài khoản của bạn đã bị xóa thành công.');
}

// ======================= Nhóm gia đình =======================
function requireGroup(actor) {
  if (!actor.group_id) fail(404, '00096', 'Bạn không thuộc về nhóm nào');
}
function requireGroupAdmin(actor, code = '00104', msg = 'Bạn không phải trưởng nhóm, không thể thực hiện thao tác này') {
  requireGroup(actor);
  if (actor.group_role !== 'admin') fail(403, code, msg);
}
const groupOk = async (actor, code, message) => ok(code, message, { group: await groupJson(actor.group_id) });

export async function getGroup(actor) {
  requireGroup(actor);
  return groupOk(actor, '00098', 'Thành công');
}

const SCOPED_TABLES = ['fridge_items', 'shopping_lists', 'recipes', 'meal_plans', 'stock_events', 'ai_suggestions'];

export async function createGroup(actor, body = {}) {
  if (actor.group_id) fail(409, '00093', 'Không thể tạo nhóm, bạn đã thuộc về một nhóm rồi');
  const group = await tx(async () => {
    const g = await insert('groups', { name: str(body.name) || `Gia đình ${actor.name}`.slice(0, 100) });
    await insert('group_members', { group_id: g.id, user_id: actor.id, role: 'admin' });
    // Dữ liệu kho cá nhân trước đó được chuyển sang nhóm.
    await mergePersonalData(actor.id, g.id);
    await audit(actor, 'group.create', 'group', g.id);
    return g;
  });
  return ok('00095', 'Tạo nhóm thành công', { group: await groupJson(group.id) }, 201);
}

export async function renameGroup(actor, body) {
  requireGroupAdmin(actor);
  const name = str(body.name);
  if (!name || name.length > 100) fail(400, '00025', 'Vui lòng cung cấp tên nhóm hợp lệ (tối đa 100 ký tự).');
  await update('groups', actor.group_id, { name });
  await audit(actor, 'group.rename', 'group', actor.group_id, { name });
  return groupOk(actor, '00502', 'Đổi tên nhóm thành công');
}

/** Gộp dữ liệu kho cá nhân của người mới vào nhóm. */
async function mergePersonalData(userId, groupId) {
  for (const t of SCOPED_TABLES) await query(`UPDATE ${t} SET group_id = $1, owner_user_id = NULL WHERE owner_user_id = $2`, [groupId, userId]);
  await query('UPDATE foods SET group_id = $1 WHERE group_id IS NULL AND created_by = $2', [groupId, userId]);
}

const INVITE_TTL_SQL = `i.created_at > now() - interval '7 days'`;

/** Trưởng nhóm mời một người; người đó phải chấp nhận (acceptInvite) mới vào nhóm. */
export async function addMember(actor, body) {
  if (isBlank(body.username)) fail(400, '00100', 'Thiếu username');
  requireGroupAdmin(actor, '00017', 'Truy cập bị từ chối. Chỉ trưởng nhóm được thêm thành viên.');
  const u = await findByUsername(body.username);
  if (!u) fail(404, '00099x', 'Không tồn tại user này');
  if (await one('SELECT 1 FROM group_members WHERE user_id = $1', [u.id])) fail(409, '00099', 'Người này đã thuộc về một nhóm');
  if (await one(`SELECT 1 FROM group_invites i WHERE i.group_id = $1 AND i.invitee_user_id = $2 AND i.status = 'pending' AND ${INVITE_TTL_SQL}`, [actor.group_id, u.id]))
    fail(409, '00442', 'Đã gửi lời mời cho người này, đang chờ họ chấp nhận.');
  await tx(async () => {
    // Lời mời cũ đã hết hạn nhưng còn ở trạng thái pending thì đóng lại để tạo lời mời mới.
    await query(`UPDATE group_invites SET status = 'cancelled', decided_at = now() WHERE group_id = $1 AND invitee_user_id = $2 AND status = 'pending'`, [actor.group_id, u.id]);
    const inv = await insert('group_invites', { group_id: actor.group_id, invitee_user_id: u.id, inviter_user_id: actor.id });
    await notify(u.id, 'group_invite', 'Lời mời vào nhóm', `${actor.name} mời bạn vào nhóm "${actor.group_name}".`,
      { inviteId: inv.id, groupId: actor.group_id, groupName: actor.group_name, inviterName: actor.name });
    await audit(actor, 'group.invite', 'user', u.id, { username: u.username });
  });
  return groupOk(actor, '00102', 'Đã gửi lời mời. Người này cần chấp nhận để vào nhóm.');
}

const inviteJson = (i) => ({
  id: i.id, groupId: i.group_id, groupName: i.group_name, inviterName: i.inviter_name,
  createdAt: new Date(i.created_at).toISOString(),
});

/** Các lời mời đang chờ của chính người dùng. */
export async function myInvites(actor) {
  const rows = await query(
    `SELECT i.*, g.name group_name, u.name inviter_name FROM group_invites i
       JOIN groups g ON g.id = i.group_id LEFT JOIN users u ON u.id = i.inviter_user_id
      WHERE i.invitee_user_id = $1 AND i.status = 'pending' AND ${INVITE_TTL_SQL} ORDER BY i.created_at DESC`,
    [actor.id],
  );
  return ok('00098', 'Thành công', { invites: rows.map(inviteJson) });
}

async function pendingInviteFor(actor, inviteId) {
  const id = intId(inviteId);
  if (!id) fail(400, '00448', 'Vui lòng cung cấp inviteId hợp lệ.');
  const inv = await one(
    `SELECT i.*, g.name group_name FROM group_invites i JOIN groups g ON g.id = i.group_id
      WHERE i.id = $1 AND i.invitee_user_id = $2 AND i.status = 'pending' AND ${INVITE_TTL_SQL}`,
    [id, actor.id],
  );
  if (!inv) fail(404, '00445', 'Lời mời không tồn tại, đã hết hạn hoặc đã được xử lý.');
  return inv;
}

export async function acceptInvite(actor, body) {
  const inv = await pendingInviteFor(actor, body.inviteId);
  if (actor.group_id) fail(409, '00093', 'Bạn đã thuộc về một nhóm, hãy rời nhóm hiện tại trước khi chấp nhận lời mời.');
  await tx(async () => {
    await insert('group_members', { group_id: inv.group_id, user_id: actor.id, role: 'member' });
    await mergePersonalData(actor.id, inv.group_id);
    await query(`UPDATE group_invites SET status = 'accepted', decided_at = now() WHERE id = $1`, [inv.id]);
    // Lời mời còn lại của người này (từ nhóm khác) không còn ý nghĩa.
    await query(`UPDATE group_invites SET status = 'cancelled', decided_at = now() WHERE invitee_user_id = $1 AND status = 'pending'`, [actor.id]);
    if (inv.inviter_user_id) await notify(inv.inviter_user_id, 'group', 'Lời mời được chấp nhận', `${actor.name} đã tham gia nhóm "${inv.group_name}".`, { groupId: inv.group_id });
    await audit(actor, 'group.accept_invite', 'group', inv.group_id);
  });
  return ok('00443', 'Bạn đã tham gia nhóm', { group: await groupJson(inv.group_id) });
}

export async function declineInvite(actor, body) {
  const inv = await pendingInviteFor(actor, body.inviteId);
  await tx(async () => {
    await query(`UPDATE group_invites SET status = 'declined', decided_at = now() WHERE id = $1`, [inv.id]);
    if (inv.inviter_user_id) await notify(inv.inviter_user_id, 'group', 'Lời mời bị từ chối', `${actor.name} đã từ chối lời mời vào nhóm "${inv.group_name}".`, { groupId: inv.group_id });
    await audit(actor, 'group.decline_invite', 'group', inv.group_id);
  });
  return ok('00444', 'Đã từ chối lời mời');
}

/** Trưởng nhóm thu hồi lời mời chưa được chấp nhận. */
export async function cancelInvite(actor, body) {
  requireGroupAdmin(actor);
  const id = intId(body.inviteId);
  if (!id) fail(400, '00448', 'Vui lòng cung cấp inviteId hợp lệ.');
  const r = await query(
    `UPDATE group_invites SET status = 'cancelled', decided_at = now() WHERE id = $1 AND group_id = $2 AND status = 'pending' RETURNING id`,
    [id, actor.group_id],
  );
  if (!r.length) fail(404, '00445', 'Lời mời không tồn tại, đã hết hạn hoặc đã được xử lý.');
  await audit(actor, 'group.cancel_invite', 'group_invite', id);
  return groupOk(actor, '00447', 'Đã thu hồi lời mời');
}

export async function removeMember(actor, body) {
  if (isBlank(body.username)) fail(400, '00107', 'Thiếu username');
  requireGroupAdmin(actor);
  const m = await one(
    `SELECT u.* FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 AND lower(u.username) = lower($2)`,
    [actor.group_id, String(body.username).trim()],
  );
  if (!m) fail(404, '00103', 'Người này chưa vào nhóm nào');
  if (m.id === actor.id) fail(400, '00503', 'Trưởng nhóm không thể tự xóa mình, hãy chuyển quyền hoặc rời nhóm.');
  await tx(async () => {
    await query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [actor.group_id, m.id]);
    await query('UPDATE shopping_lists SET assigned_user_id = NULL WHERE group_id = $1 AND assigned_user_id = $2', [actor.group_id, m.id]);
    await notify(m.id, 'group', 'Bạn đã bị xóa khỏi nhóm', `${actor.name} đã xóa bạn khỏi nhóm "${actor.group_name}".`, { groupId: actor.group_id });
    await audit(actor, 'group.remove_member', 'user', m.id, { username: m.username });
  });
  return groupOk(actor, '00106', 'Xóa thành công');
}

export async function transferLeader(actor, body) {
  requireGroupAdmin(actor);
  const m = await one(
    `SELECT u.id FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 AND lower(u.username) = lower($2)`,
    [actor.group_id, String(body.username ?? '').trim()],
  );
  if (!m) fail(404, '00103', 'Người này không thuộc nhóm của bạn');
  if (m.id !== actor.id) {
    await tx(async () => {
      // Nhóm luôn có đúng một trưởng nhóm khi kết thúc giao dịch.
      await query(`UPDATE group_members SET role = 'member' WHERE group_id = $1 AND user_id = $2`, [actor.group_id, actor.id]);
      await query(`UPDATE group_members SET role = 'admin' WHERE group_id = $1 AND user_id = $2`, [actor.group_id, m.id]);
      await audit(actor, 'group.transfer_leader', 'user', m.id);
    });
  }
  return groupOk(actor, '00504', 'Chuyển quyền trưởng nhóm thành công');
}

export async function leaveGroup(actor) {
  requireGroup(actor);
  const [{ n }] = await query('SELECT count(*)::int n FROM group_members WHERE group_id = $1 AND user_id <> $2', [actor.group_id, actor.id]);
  if (actor.group_role === 'admin' && n > 0) fail(400, '00501', 'Hãy chuyển quyền trưởng nhóm trước khi rời nhóm.');
  await tx(async () => {
    await query('DELETE FROM group_members WHERE user_id = $1', [actor.id]);
    if (n === 0) await query('DELETE FROM groups WHERE id = $1', [actor.group_id]);
    await audit(actor, 'group.leave', 'group', actor.group_id);
  });
  return ok('00505', 'Bạn đã rời nhóm');
}
