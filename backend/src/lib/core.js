// Tiện ích dùng chung cho tầng Service: lỗi nghiệp vụ, phản hồi, ngữ cảnh thực thi, phạm vi dữ liệu, nhật ký.
import { AsyncLocalStorage } from 'node:async_hooks';
import { query, one, insert, afterCommit } from '../db/index.js';
import { sendPush } from './push.js';

/** Lỗi nghiệp vụ mang mã phản hồi của hệ thống (Bảng 29). */
export class ApiError extends Error {
  constructor(status, code, message, data = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}
export const fail = (status, code, message, data) => {
  throw new ApiError(status, code, message, data);
};
/** Kết quả thành công của một Service: dùng chung cho REST Controller và AI Tool Registry. */
export const ok = (code, message, data = null, status = 200) => ({ code, message, data, status });

// ---------------- Ngữ cảnh thực thi ----------------
// source = app | ai | system ; aiActionId = hành động AI đang chạy (để ghi audit_logs).
const ctxStore = new AsyncLocalStorage();
export const withContext = (ctx, fn) => ctxStore.run({ ...(ctxStore.getStore() || {}), ...ctx }, fn);
export const currentContext = () => ctxStore.getStore() || { source: 'app' };

export async function audit(actor, action, entityType = null, entityId = null, metadata = {}) {
  const { source = 'app', aiActionId = null } = currentContext();
  await insert('audit_logs', {
    actor_user_id: actor?.id ?? null,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata: JSON.stringify(metadata ?? {}),
    source,
    ai_action_id: aiActionId,
  });
}

// ---------------- Người dùng hiện tại ("actor") ----------------
/** Nạp người dùng kèm nhóm và vai trò trong nhóm. Quyền luôn được tính lại tại thời điểm gọi. */
export async function loadActor(userId) {
  return one(
    `SELECT u.*, gm.group_id, gm.role AS group_role, g.name AS group_name
       FROM users u
       LEFT JOIN group_members gm ON gm.user_id = u.id
       LEFT JOIN groups g ON g.id = gm.group_id
      WHERE u.id = $1`,
    [userId],
  );
}

/** Trưởng nhóm, hoặc người chưa vào nhóm (toàn quyền với kho cá nhân). */
export const isLeader = (a) => !a.group_id || a.group_role === 'admin';

/** Phạm vi dữ liệu: nhóm nếu đã vào nhóm, ngược lại là kho cá nhân. */
export const scopeCols = (a) => (a.group_id ? { group_id: a.group_id, owner_user_id: null } : { group_id: null, owner_user_id: a.id });
/** Điều kiện SQL cho phạm vi: scopeSql(actor, 't', 3) -> ['t.group_id = $3', [id]] */
export function scopeSql(a, alias = '', idx = 1) {
  const p = alias ? `${alias}.` : '';
  return a.group_id ? [`${p}group_id = $${idx}`, [a.group_id]] : [`${p}owner_user_id = $${idx}`, [a.id]];
}
export const inScope = (a, row) => (a.group_id ? row.group_id === a.group_id : row.owner_user_id === a.id);

// ---------------- Kiểm tra đầu vào ----------------
export const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';
export const str = (v) => (isBlank(v) ? null : String(v).trim());
export function num(v) {
  if (isBlank(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}
export const round3 = (n) => Math.round(n * 1000) / 1000;
export function parseDate(v) {
  if (isBlank(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function intId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
export const norm = (s) => String(s ?? '').trim().toLowerCase();

/** Ngày 'YYYY-MM-DD' theo múi giờ IANA. Formatter được lưu đệm theo múi giờ vì tạo mới rất tốn CPU. */
const ymdFormatters = new Map();
export function ymdInTz(date, tz = 'Asia/Ho_Chi_Minh') {
  let fmt = ymdFormatters.get(tz);
  if (fmt === undefined) {
    try {
      fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
      fmt = null; // múi giờ không hợp lệ -> dùng UTC
    }
    ymdFormatters.set(tz, fmt);
  }
  return fmt ? fmt.format(new Date(date)) : new Date(date).toISOString().slice(0, 10);
}

export function paginate(q, def = 20, max = 100) {
  const limit = Math.max(1, Math.min(max, Number(q.limit) || def));
  const page = Math.max(1, Number(q.page) || 1);
  return { limit, page, offset: (page - 1) * limit };
}
export const pageResult = (key, rows, total, { page, limit }) => ({
  [key]: rows,
  page,
  totalPages: Math.max(1, Math.ceil(total / limit)),
  total,
});

/** Ghi thông báo vào hộp thư; nếu là thông báo mới (không trùng dedupe_key) thì đẩy tới thiết bị sau khi giao dịch COMMIT. */
export async function notify(userId, type, title, body, data = {}, dedupeKey = null) {
  const [row] = await query(
    `INSERT INTO notifications (user_id, type, title, body, data, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id`,
    [userId, type, title, body, JSON.stringify(data), dedupeKey],
  );
  if (row) afterCommit(() => sendPush(userId, { title, body, data: { ...data, type, notificationId: row.id } }));
}
