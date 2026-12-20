// Thông báo (UC06), thống kê (UC10) và quản trị hệ thống (UC11).
import { query, one, update } from '../db/index.js';
import { fail, ok, audit, scopeSql, isBlank, paginate, pageResult, intId, round3 } from '../lib/core.js';
import { userJson } from './views.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);

// ======================= Thông báo =======================
export async function listNotifications(actor, q = {}) {
  const unreadOnly = q.unreadOnly === 'true';
  const pg = paginate(q, 30, 100);
  const [{ unread }] = await query('SELECT count(*)::int unread FROM notifications WHERE user_id = $1 AND read_at IS NULL', [actor.id]);
  const filter = unreadOnly ? 'AND read_at IS NULL' : '';
  const [{ total }] = await query(`SELECT count(*)::int total FROM notifications WHERE user_id = $1 ${filter}`, [actor.id]);
  const rows = await query(
    `SELECT * FROM notifications WHERE user_id = $1 ${filter} ORDER BY created_at DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    [actor.id],
  );
  const items = rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, read: !!n.read_at, createdAt: iso(n.created_at) }));
  return ok('00098', 'Thành công', { ...pageResult('notifications', items, total, pg), unreadCount: unread });
}

export async function markRead(actor, body) {
  if (body.all) await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [actor.id]);
  else {
    const ids = (body.ids || []).map(intId).filter(Boolean);
    if (ids.length) await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::bigint[]) AND read_at IS NULL', [actor.id, ids]);
  }
  return ok('00098', 'Đã đánh dấu đã đọc');
}

// ======================= Token thiết bị (push) =======================
const PLATFORMS = ['android', 'ios', 'web'];

/** Đăng ký (hoặc chuyển sang tài khoản hiện tại) token FCM của thiết bị. */
export async function registerDeviceToken(actor, body) {
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (token.length < 20 || token.length > 4096) fail(400, '00441', 'Vui lòng cung cấp token thiết bị hợp lệ.');
  const platform = PLATFORMS.includes(body.platform) ? body.platform : 'android';
  await query(
    `INSERT INTO device_tokens (user_id, token, platform) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET user_id = $1, platform = $3, last_seen = now()`,
    [actor.id, token, platform],
  );
  return ok('00439', 'Đã đăng ký thiết bị nhận thông báo.');
}

/** Hủy token khi đăng xuất để thiết bị không còn nhận thông báo của tài khoản này. */
export async function removeDeviceToken(actor, body) {
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) fail(400, '00441', 'Vui lòng cung cấp token thiết bị hợp lệ.');
  await query('DELETE FROM device_tokens WHERE user_id = $1 AND token = $2', [actor.id, token]);
  return ok('00440', 'Đã hủy đăng ký thiết bị nhận thông báo.');
}

// ======================= Thống kê =======================
function rangeSql(q, col, params) {
  const where = [];
  if (q.from) { params.push(String(q.from).slice(0, 10)); where.push(`${col} >= $${params.length}::date`); }
  if (q.to) { params.push(String(q.to).slice(0, 10)); where.push(`${col} < $${params.length}::date + 1`); }
  return where.length ? ` AND ${where.join(' AND ')}` : '';
}

export async function stats(actor, q = {}) {
  const [cond, p] = scopeSql(actor, 'e', 1);
  const params = [...p];
  const range = rangeSql(q, 'e.occurred_at', params);
  const rows = await query(
    `SELECT e.type, e.food_id, f.name food_name, un.name unit_name, c.name category_name, count(*)::int n, sum(e.quantity) qty
       FROM stock_events e JOIN foods f ON f.id = e.food_id JOIN units un ON un.id = f.unit_id JOIN categories c ON c.id = f.category_id
      WHERE ${cond}${range}
      GROUP BY e.type, e.food_id, f.name, un.name, c.name`,
    params,
  );
  const totals = { purchase: 0, add: 0, consume: 0, discard: 0, adjust: 0, remove: 0 };
  const byFood = new Map(), byCat = new Map();
  for (const r of rows) {
    totals[r.type] += r.n;
    const fs = byFood.get(r.food_id) || { foodName: r.food_name, unit: r.unit_name, category: r.category_name, purchased: 0, added: 0, consumed: 0, discarded: 0 };
    const key = { purchase: 'purchased', add: 'added', consume: 'consumed', discard: 'discarded' }[r.type];
    if (key) fs[key] = round3(fs[key] + r.qty);
    byFood.set(r.food_id, fs);
    const cs = byCat.get(r.category_name) || { category: r.category_name, inEvents: 0, consumeEvents: 0, discardEvents: 0 };
    if (r.type === 'purchase' || r.type === 'add') cs.inEvents += r.n;
    if (r.type === 'consume') cs.consumeEvents += r.n;
    if (r.type === 'discard') cs.discardEvents += r.n;
    byCat.set(r.category_name, cs);
  }
  const [lc, lp] = scopeSql(actor, 'l', 1);
  const lparams = [...lp];
  const lrange = rangeSql(q, 'l.created_at', lparams);
  const [shop] = await query(
    `SELECT count(DISTINCT l.id)::int lists, count(t.id)::int items, count(t.id) FILTER (WHERE t.status <> 'pending')::int purchased
       FROM shopping_lists l LEFT JOIN shopping_tasks t ON t.list_id = l.id WHERE ${lc}${lrange}`,
    lparams,
  );
  const used = totals.consume + totals.discard;
  return ok('00098', 'Thành công', {
    from: q.from || '', to: q.to || '', totals,
    wasteRate: used ? Math.round((totals.discard / used) * 1000) / 1000 : 0,
    shopping: { lists: shop.lists, items: shop.items, purchasedItems: shop.purchased },
    byFood: [...byFood.values()], byCategory: [...byCat.values()],
  });
}

export async function stockEvents(actor, q = {}) {
  const [cond, p] = scopeSql(actor, 'e', 1);
  const params = [...p];
  let where = cond + rangeSql(q, 'e.occurred_at', params);
  if (q.type) { params.push(q.type); where += ` AND e.type = $${params.length}`; }
  const pg = paginate(q, 50, 200);
  const [{ total }] = await query(`SELECT count(*)::int total FROM stock_events e WHERE ${where}`, params);
  const rows = await query(
    `SELECT e.*, f.name food_name, un.name unit_name, u.name actor_name
       FROM stock_events e JOIN foods f ON f.id = e.food_id JOIN units un ON un.id = f.unit_id LEFT JOIN users u ON u.id = e.actor_user_id
      WHERE ${where} ORDER BY e.occurred_at DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params,
  );
  const events = rows.map((e) => ({
    id: e.id, type: e.type, foodName: e.food_name, unit: e.unit_name, quantity: e.quantity,
    actor: { name: e.actor_name }, note: e.note, occurredAt: iso(e.occurred_at),
  }));
  return ok('00098', 'Thành công', pageResult('events', events, total, pg));
}

// ======================= Quản trị =======================
export function requireSystemAdmin(actor) {
  if (actor.system_role !== 'admin') fail(403, '00019', 'Truy cập bị từ chối. Bạn không có quyền truy cập.');
}

export async function adminListUsers(actor, q = {}) {
  requireSystemAdmin(actor);
  const params = [];
  let where = 'TRUE';
  if (!isBlank(q.q)) {
    params.push(`%${String(q.q).toLowerCase()}%`);
    where = `(lower(u.name) LIKE $1 OR lower(u.email) LIKE $1 OR lower(coalesce(u.username, '')) LIKE $1)`;
  }
  const pg = paginate(q, 20, 100);
  const [{ total }] = await query(`SELECT count(*)::int total FROM users u WHERE ${where}`, params);
  const rows = await query(
    `SELECT u.*, gm.group_id, gm.role group_role, g.name group_name FROM users u
       LEFT JOIN group_members gm ON gm.user_id = u.id LEFT JOIN groups g ON g.id = gm.group_id
      WHERE ${where} ORDER BY u.id LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params,
  );
  return ok('00089', 'Thành công', pageResult('users', rows.map(userJson), total, pg));
}

export async function adminUpdateUser(actor, body) {
  requireSystemAdmin(actor);
  const u = await one('SELECT * FROM users WHERE id = $1', [intId(body.userId)]);
  if (!u) fail(404, '00052', 'Không thể tìm thấy người dùng.');
  if (u.id === actor.id && (body.isActive === false || body.systemRole === 'user')) fail(400, '00510', 'Không thể tự khóa hoặc tự hạ quyền chính mình');
  const patch = {};
  if (body.isActive !== undefined) patch.is_active = !!body.isActive;
  if (body.systemRole !== undefined) {
    if (!['user', 'admin'].includes(body.systemRole)) fail(400, '00025', 'systemRole chỉ nhận user hoặc admin');
    patch.system_role = body.systemRole;
  }
  await update('users', u.id, patch);
  if (patch.is_active === false) await query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
  if (body.dailyTokenLimit !== undefined) {
    const lim = Number(body.dailyTokenLimit);
    if (!(lim > 0)) fail(400, '00025', 'dailyTokenLimit phải lớn hơn 0');
    await query(
      `INSERT INTO ai_user_settings (user_id, daily_token_limit) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET daily_token_limit = $2, updated_at = now()`,
      [u.id, Math.floor(lim)],
    );
  }
  await audit(actor, 'admin.user.update', 'user', u.id, { ...body, userId: undefined });
  return ok('00086', 'Đã cập nhật người dùng');
}

export async function adminLogs(actor, q = {}) {
  requireSystemAdmin(actor);
  const params = [];
  const where = ['TRUE'];
  if (!isBlank(q.action)) { params.push(`%${q.action}%`); where.push(`l.action LIKE $${params.length}`); }
  if (!isBlank(q.source)) { params.push(q.source); where.push(`l.source = $${params.length}`); }
  if (!isBlank(q.userId)) { params.push(Number(q.userId)); where.push(`l.actor_user_id = $${params.length}`); }
  const w = where.join(' AND ') + rangeSql(q, 'l.occurred_at', params);
  const pg = paginate(q, 50, 200);
  const [{ total }] = await query(`SELECT count(*)::int total FROM audit_logs l WHERE ${w}`, params);
  const rows = await query(
    `SELECT l.*, u.name actor_name, u.email actor_email FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE ${w} ORDER BY l.occurred_at DESC, l.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params,
  );
  const logs = rows.map((l) => ({
    id: l.id, actorId: l.actor_user_id, action: l.action, entityType: l.entity_type, entityId: l.entity_id,
    source: l.source, aiActionId: l.ai_action_id, occurredAt: iso(l.occurred_at), metadata: l.metadata,
    actor: l.actor_name ? { name: l.actor_name, email: l.actor_email } : null,
  }));
  return ok('00109', 'Lấy log hệ thống thành công', pageResult('logs', logs, total, pg));
}
