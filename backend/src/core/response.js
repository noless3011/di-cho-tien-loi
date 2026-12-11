// Chuẩn phản hồi chung: mọi API trả về { code, message, data }.
import { MESSAGES } from './codes.js';

/** Lỗi nghiệp vụ mang mã phản hồi. Ném ra ở bất kỳ đâu, middleware lỗi sẽ chuyển thành JSON. */
export class ApiError extends Error {
  constructor(status, code, message, data = null) {
    super(message ?? MESSAGES[code] ?? 'Lỗi');
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

/**
 * Ném lỗi nghiệp vụ. Bỏ trống message thì lấy theo bảng mã trong codes.js.
 *   fail(400, '00025')
 *   fail(404, '00036', 'Không tìm thấy tài khoản với địa chỉ email này.')
 */
export function fail(status, code, message, data) {
  throw new ApiError(status, code, message, data);
}

/**
 * Kết quả thành công của một service (chưa gửi đi).
 *   return ok('00047', { accessToken })            -> message theo bảng mã
 *   return ok('00095', 'Tạo nhóm thành công', { group }, 201)
 */
export function ok(code, messageOrData, data, status = 200) {
  if (typeof messageOrData !== 'string') return { code, message: MESSAGES[code] ?? 'Thành công', data: messageOrData ?? null, status };
  return { code, message: messageOrData, data: data ?? null, status };
}

/** Gửi kết quả ok(...) về client. */
export const send = (res, r) => res.status(r.status || 200).json({ code: r.code, message: r.message, data: r.data ?? null });

/**
 * Bọc handler async trả về ok(...):
 *   router.get('/food', requireAuth, handle((req) => foodService.list(req.user, req.query)))
 */
export const handle = (fn) => async (req, res) => send(res, await fn(req, res));
