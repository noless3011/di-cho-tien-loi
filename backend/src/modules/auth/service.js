// UC01 - Xác thực: đăng ký, xác minh email, đăng nhập, làm mới token, đăng xuất, quên mật khẩu.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../../core/config.js';
import { query, one, insert, update, tx } from '../../core/db.js';
import { fail, ok } from '../../core/response.js';
import { isBlank, str, isEmail, norm } from '../../core/validate.js';
import { writeLog } from '../../core/logger.js';
import { sendCodeMail } from '../../core/mailer.js';
import { signAccessToken } from '../../core/tokens.js';
import { findByEmail, findByUsername, userJson, sha256 } from '../users/service.js';
import { passwordOk, nameOk, usernameOk, LANGUAGES, timezoneOk } from '../users/validators.js';

// ======================= Phiên đăng nhập =======================

async function issueSession(user, deviceId = null) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await insert('auth_sessions', {
    user_id: user.id,
    refresh_token_hash: sha256(refreshToken),
    device_id: deviceId,
    expires_at: new Date(Date.now() + config.refreshTokenTtlDays * 86_400_000),
  });
  return { accessToken: signAccessToken(user), refreshToken };
}

// ======================= Mã xác minh =======================

/** Tạo mã 6 số, gửi email; trả về token (gửi cho ứng dụng) để ghép với mã khi xác minh. */
async function createCode(user, purpose) {
  await query('UPDATE verification_codes SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL', [user.id, purpose]);
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const token = crypto.randomBytes(24).toString('base64url');
  await insert('verification_codes', {
    user_id: user.id,
    purpose,
    token_hash: sha256(token),
    code_hash: sha256(`${token}:${code}`),
    expires_at: new Date(Date.now() + config.otpTtlMin * 60_000),
  });
  await sendCodeMail(user.email, code, purpose);
  return token;
}

/** Kiểm tra mã gắn với token; tối đa otpMaxAttempts lần nhập sai. Trả về user_id. */
async function consumeCode(token, code, purpose) {
  if (isBlank(code)) fail(400, '00053');
  const v = await one(
    'SELECT * FROM verification_codes WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()',
    [sha256(token ?? ''), purpose],
  );
  if (!v || v.attempt_count >= config.otpMaxAttempts) fail(400, '00055', 'Mã đã hết hạn hoặc không hợp lệ, vui lòng yêu cầu gửi lại mã.');
  if (v.code_hash !== sha256(`${token}:${String(code).trim()}`)) {
    await query('UPDATE verification_codes SET attempt_count = attempt_count + 1 WHERE id = $1', [v.id]);
    fail(400, '00054', 'Mã bạn nhập không khớp với mã chúng tôi đã gửi đến email của bạn. Vui lòng kiểm tra lại.');
  }
  await query('UPDATE verification_codes SET used_at = now() WHERE id = $1', [v.id]);
  return v.user_id;
}

// ======================= Đăng ký / xác minh =======================

/** Sinh username duy nhất từ email khi người dùng không nhập (thêm thành viên nhóm cần username). */
async function generateUsername(email) {
  let base = email.split('@')[0].normalize('NFD').replace(/[^\w.]/g, '').slice(0, 10);
  if (base.length < 4) base = (base + 'user').slice(0, 10);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}${crypto.randomInt(10, 9999)}`;
    if (!(await findByUsername(candidate))) return candidate;
  }
  return `u${crypto.randomBytes(6).toString('hex')}`.slice(0, 14);
}

/** POST user/ */
export async function register(body) {
  const email = str(body.email);
  const name = str(body.name);
  const username = str(body.username);
  if (!email || isBlank(body.password) || !name) fail(400, '00025');
  if (!isEmail(email)) fail(400, '00026');
  if (!passwordOk(body.password)) fail(400, '00027');
  if (!nameOk(name)) fail(400, '00028');
  if (username && !usernameOk(username)) fail(400, '00081');
  if (await findByEmail(email)) fail(409, '00032');
  if (username && (await findByUsername(username))) fail(409, '00084');

  return tx(async () => {
    const user = await insert('users', {
      email,
      password_hash: await bcrypt.hash(String(body.password), config.bcryptRounds),
      name,
      username: username ?? (await generateUsername(email)),
      language: LANGUAGES.includes(body.language) ? body.language : 'vi',
      timezone: body.timezone && timezoneOk(body.timezone) ? body.timezone : 'Asia/Ho_Chi_Minh',
      device_id: str(body.deviceId),
    });
    await writeLog(user, 'user.register', { entityType: 'user', entityId: user.id });
    const confirmToken = await createCode(user, 'verify');
    return ok('00035', 'Bạn đã đăng ký thành công. Mã xác minh đã được gửi đến email của bạn.', { confirmToken, user: userJson(user) }, 201);
  });
}

/** POST user/send-verification-code/ */
export async function sendVerificationCode(body) {
  if (isBlank(body.email)) fail(400, '00005');
  const user = await findByEmail(body.email);
  if (!user) fail(404, '00036');
  if (user.email_verified_at) return ok('00058', 'Địa chỉ email của bạn đã được xác minh.', { confirmToken: null });
  return ok('00048', { confirmToken: await createCode(user, 'verify') });
}

/** POST user/verify-email/ (code + token nhận được khi đăng ký / gửi lại mã) */
export async function verifyEmail(body) {
  const userId = await consumeCode(body.token, body.code, 'verify');
  await query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [userId]);
  await writeLog({ id: userId }, 'user.verify_email', { entityType: 'user', entityId: userId });
  return ok('00058');
}

// ======================= Đăng nhập / phiên =======================

/** POST user/login/ - đăng nhập bằng email (hoặc username). */
export async function login(body) {
  const key = str(body.email);
  if (!key || isBlank(body.password)) fail(400, '00038');
  if (key.includes('@') && !isEmail(key)) fail(400, '00039');
  if (!passwordOk(String(body.password))) fail(400, '00040');
  const user = key.includes('@') ? await findByEmail(key) : await findByUsername(key);
  if (!user) fail(404, '00042');
  if (!(await bcrypt.compare(String(body.password), user.password_hash))) fail(401, '00045');
  if (!user.is_active) fail(403, '00501');
  if (!user.email_verified_at) fail(403, '00044');
  if (str(body.deviceId)) await update('users', user.id, { device_id: str(body.deviceId) });
  const tokens = await issueSession(user, str(body.deviceId));
  await writeLog(user, 'user.login', { entityType: 'user', entityId: user.id });
  return ok('00047', { ...tokens, user: userJson(user) });
}

/** POST user/refresh-token/ - refresh token dùng một lần: thu hồi phiên cũ, cấp phiên mới. */
export async function refreshToken(body) {
  if (isBlank(body.refreshToken)) fail(400, '00059');
  const s = await one('SELECT * FROM auth_sessions WHERE refresh_token_hash = $1', [sha256(body.refreshToken)]);
  if (!s) fail(401, '00063');
  if (s.revoked_at) {
    // Token đã dùng bị gửi lại -> có thể bị đánh cắp: thu hồi toàn bộ phiên của người dùng.
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [s.user_id]);
    fail(401, '00061');
  }
  if (new Date(s.expires_at) < new Date()) fail(401, '00062');
  const user = await one('SELECT * FROM users WHERE id = $1', [s.user_id]);
  if (!user || !user.is_active) fail(401, '00063');
  return tx(async () => {
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE id = $1', [s.id]);
    return ok('00065', await issueSession(user, s.device_id));
  });
}

/** POST user/logout/ - gửi kèm refreshToken để thu hồi phiên. */
export async function logout(body) {
  if (!isBlank(body.refreshToken)) {
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL', [sha256(body.refreshToken)]);
  }
  return ok('00050');
}

// ======================= Quên mật khẩu (API mở rộng) =======================

/** POST user/send-password-reset-code/ { email } -> { confirmToken } */
export async function sendPasswordResetCode(body) {
  if (isBlank(body.email)) fail(400, '00005');
  const user = await findByEmail(body.email);
  if (!user) fail(404, '00036');
  return ok('00048', { confirmToken: await createCode(user, 'reset') });
}

/** POST user/verify-password-reset-code/ { token, code } -> { resetToken } */
export async function verifyPasswordResetCode(body) {
  const userId = await consumeCode(body.token, body.code, 'reset');
  const resetToken = crypto.randomBytes(24).toString('base64url');
  await insert('verification_codes', {
    user_id: userId,
    purpose: 'reset_confirmed',
    token_hash: sha256(resetToken),
    code_hash: sha256(crypto.randomBytes(16)),
    expires_at: new Date(Date.now() + config.otpTtlMin * 60_000),
  });
  return ok('00502', { resetToken });
}

/** POST user/reset-password/ { token: resetToken, newPassword, email? } */
export async function resetPassword(body) {
  if (!passwordOk(body.newPassword)) fail(400, '00066');
  const v = await one(
    `SELECT v.*, u.email FROM verification_codes v JOIN users u ON u.id = v.user_id
      WHERE v.token_hash = $1 AND v.purpose = 'reset_confirmed' AND v.used_at IS NULL AND v.expires_at > now()`,
    [sha256(body.token ?? '')],
  );
  if (!v || (body.email && norm(v.email) !== norm(body.email))) fail(400, '00055', 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
  await tx(async () => {
    await query('UPDATE verification_codes SET used_at = now() WHERE id = $1', [v.id]);
    await query('UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1', [
      v.user_id,
      await bcrypt.hash(String(body.newPassword), config.bcryptRounds),
    ]);
    await query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [v.user_id]);
  });
  await writeLog({ id: v.user_id }, 'user.reset_password', { entityType: 'user', entityId: v.user_id });
  return ok('00068');
}
