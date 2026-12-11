// UC12 - Quản lý tài khoản cá nhân. Module khác có thể import: userJson, findByUsername, findByEmail, findById.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../../core/config.js';
import { query, one, update, tx } from '../../core/db.js';
import { fail, ok } from '../../core/response.js';
import { isBlank, norm, parseDate } from '../../core/validate.js';
import { writeLog } from '../../core/logger.js';
import { removeImage } from '../../core/upload.js';
import { nameOk, usernameOk, passwordOk, LANGUAGES, GENDERS, timezoneOk } from './validators.js';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

export const findById =(id) => one('SELECT * FROM users WHERE id = $1', [id]);
export const findByEmail = (email) => one('SELECT * FROM users WHERE lower(email) = lower($1)', [String(email ?? '').trim()]);
export const findByUsername = (username) => one('SELECT * FROM users WHERE lower(username) = lower($1)', [String(username ?? '').trim()]);

/** Dữ liệu người dùng gửi về ứng dụng (không bao giờ gửi password_hash). */
export function userJson(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    username: u.username,
    imageUrl: u.image_url,
    language: u.language,
    timezone: u.timezone,
    gender: u.gender,
    birthDate: u.birth_date,
    role: u.system_role,
    isActive: u.is_active,
    emailVerified: Boolean(u.email_verified_at),
    createdAt: u.created_at,
  };
}

/** GET user/ */
export const getMe = async (user) => ok('00089', { user: userJson(user) });

/** PUT user/ - sửa hồ sơ (multipart nếu kèm ảnh). Chỉ sửa trường được gửi lên. */
export async function updateProfile(user, body, imageUrl) {
  const patch = {};
  if (!isBlank(body.name)) {
    if (!nameOk(body.name)) fail(400, '00077');
    patch.name = body.name.trim();
  }
  if (!isBlank(body.username) && norm(body.username) !== norm(user.username)) {
    if (!usernameOk(body.username)) fail(400, '00081');
    const taken = await findByUsername(body.username);
    if (taken && taken.id !== user.id) fail(409, '00084');
    patch.username = body.username.trim();
  }
  if (!isBlank(body.gender)) {
    if (!GENDERS.includes(body.gender)) fail(400, '00078', 'Các tùy chọn giới tính hợp lệ: female, male, other.');
    patch.gender = body.gender;
  }
  if (!isBlank(body.language)) {
    if (!LANGUAGES.includes(body.language)) fail(400, '00079', 'Các tùy chọn ngôn ngữ hợp lệ: vi, en.');
    patch.language = body.language;
  }
  if (!isBlank(body.timezone)) {
    if (!timezoneOk(body.timezone)) fail(400, '00079', 'Múi giờ không hợp lệ.');
    patch.timezone = body.timezone;
  }
  if (!isBlank(body.birthDate)) {
    const d = parseDate(body.birthDate);
    if (!d || d > new Date() || d.getFullYear() < 1900) fail(400, '00080');
    patch.birth_date = d.toISOString().slice(0, 10);
  }
  if (imageUrl) patch.image_url = imageUrl;
  if (Object.keys(patch).length) patch.updated_at = new Date();

  const updated = await update('users', user.id, patch);
  if (imageUrl && user.image_url) removeImage(user.image_url);
  await writeLog(user, 'user.update', { entityType: 'user', entityId: user.id, detail: { fields: Object.keys(patch) } });
  return ok('00086', { user: userJson(updated) });
}

/** POST user/change-password/ */
export async function changePassword(user, body) {
  if (!passwordOk(body.oldPassword) || !passwordOk(body.newPassword)) fail(400, '00069');
  if (!(await bcrypt.compare(String(body.oldPassword), user.password_hash))) fail(400, '00072');
  if (body.oldPassword === body.newPassword) fail(400, '00073');
  await tx(async () => {
    await update('users', user.id, { password_hash: await bcrypt.hash(String(body.newPassword), config.bcryptRounds), updated_at: new Date() });
    // Đăng xuất các thiết bị khác: thu hồi mọi refresh token trừ phiên hiện tại (ứng dụng gửi kèm refreshToken).
    await query(
      'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND refresh_token_hash <> $2',
      [user.id, sha256(body.refreshToken ?? '')],
    );
  });
  await writeLog(user, 'user.change_password', { entityType: 'user', entityId: user.id });
  return ok('00076');
}

/**
 * Các bước cần làm trước khi xóa tài khoản, do module khác đăng ký
 * (ví dụ module groups chặn trưởng nhóm còn thành viên, hoặc chuyển dữ liệu).
 *   registerBeforeDelete(async (user) => { if (...) fail(400, '005xx', '...') })
 */
const beforeDeleteHooks = [];
export const registerBeforeDelete = (fn) => beforeDeleteHooks.push(fn);

/** DELETE user/ */
export async function deleteAccount(user) {
  await tx(async () => {
    for (const hook of beforeDeleteHooks) await hook(user);
    await writeLog(user, 'user.delete', { entityType: 'user', entityId: user.id, detail: { email: user.email } });
    await query('DELETE FROM users WHERE id = $1', [user.id]);
  });
  if (user.image_url) removeImage(user.image_url);
  return ok('00092');
}
