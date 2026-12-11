// Ký và kiểm tra access token (JWT). Refresh token do module auth quản lý (lưu trong CSDL).
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { fail } from './response.js';

export function signAccessToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.system_role }, config.jwtSecret, { expiresIn: config.accessTokenTtlSec });
}

/** Token -> userId. Mã 00006 (thiếu token), 00011 (hết hạn: ứng dụng tự làm mới), 00012 (sai). */
export function verifyAccessToken(token) {
  if (!token) fail(401, '00006');
  try {
    return Number(jwt.verify(token, config.jwtSecret).sub);
  } catch (e) {
    if (e.name === 'TokenExpiredError') fail(401, '00011');
    fail(401, '00012');
  }
}
