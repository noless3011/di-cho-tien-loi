// Hàm kiểm tra / chuẩn hóa dữ liệu đầu vào dùng chung.

export const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

/** Chuỗi đã trim, rỗng -> null. */
export const str = (v) => (isBlank(v) ? null : String(v).trim());

/** Số; rỗng -> null; không phải số -> NaN. */
export function num(v) {
  if (isBlank(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

/** Id số nguyên dương hoặc null. */
export function intId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Date hợp lệ hoặc null. */
export function parseDate(v) {
  if (isBlank(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** So sánh không phân biệt hoa thường. */
export const norm = (s) => String(s ?? '').trim().toLowerCase();

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isEmail = (s) => typeof s === 'string' && EMAIL_RE.test(s.trim());

/** Ngày 'YYYY-MM-DD' theo múi giờ (mặc định giờ Việt Nam). */
export function ymd(date = new Date(), tz = 'Asia/Ho_Chi_Minh') {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
  } catch {
    return new Date(date).toISOString().slice(0, 10);
  }
}

/** Phân trang từ query (?page=&limit=). */
export function paginate(q = {}, def = 20, max = 100) {
  const limit = Math.max(1, Math.min(max, Number(q.limit) || def));
  const page = Math.max(1, Number(q.page) || 1);
  return { limit, page, offset: (page - 1) * limit };
}

/** Dữ liệu trả về cho danh sách có phân trang. */
export const pageResult = (key, rows, total, { page, limit }) => ({
  [key]: rows,
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});
