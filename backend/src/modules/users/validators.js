// Ràng buộc dữ liệu tài khoản, theo mã phản hồi trong tài liệu API.

/** Mật khẩu 6–20 ký tự (00027, 00040, 00066, 00069). */
export const passwordOk = (p) => typeof p === 'string' && p.length >= 6 && p.length <= 20;

/** Tên hiển thị: dài hơn 3 và ngắn hơn 30 ký tự (00028, 00077). */
export const nameOk = (n) => typeof n === 'string' && n.trim().length > 3 && n.trim().length < 30;

/** Username: dài hơn 3 và ngắn hơn 15 ký tự; chữ, số, dấu chấm, gạch dưới (00081). */
export const usernameOk = (u) => typeof u === 'string' && /^[\p{L}\p{N}_.]{4,14}$/u.test(u.trim());

export const LANGUAGES = ['vi', 'en'];
export const GENDERS = ['male', 'female', 'other'];

export function timezoneOk(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
