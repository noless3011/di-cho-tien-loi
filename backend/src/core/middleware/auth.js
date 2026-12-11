// Middleware xác thực và phân quyền hệ thống.
// Quyền theo nhóm gia đình (requireGroup, requireGroupAdmin) nằm ở modules/groups.
import { one } from '../db.js';
import { fail } from '../response.js';
import { verifyAccessToken } from '../tokens.js';

/**
 * Bắt buộc đăng nhập (header "Authorization: Bearer <accessToken>").
 * Thành công: req.user = dòng trong bảng users (id, email, name, username, system_role, ...).
 * Gắn THEO TỪNG ROUTE (hoặc router.use('/duong-dan', requireAuth)), KHÔNG dùng router.use(requireAuth) không có đường dẫn
 * vì mọi module dùng chung tiền tố /it4788 - làm vậy sẽ chặn cả các API công khai như đăng nhập.
 */
export async function requireAuth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const userId = verifyAccessToken(token);
  const user = await one('SELECT * FROM users WHERE id = $1', [userId]);
  if (!user) fail(401, '00012');
  if (!user.is_active) fail(403, '00501');
  req.user = user;
  next();
}

/** Chỉ quản trị viên hệ thống (users.system_role = 'admin'). Dùng sau requireAuth. */
export function requireSystemAdmin(req, _res, next) {
  if (req.user?.system_role !== 'admin') fail(403, '00017');
  next();
}
