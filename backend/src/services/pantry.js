// FridgeService: tủ lạnh, tiêu thụ, cất đồ đã mua và lịch sử kho.
import { query, one, insert, update, tx } from '../db/index.js';
import { fail, ok, audit, scopeCols, scopeSql, isBlank, str, num, round3, parseDate, intId, paginate, pageResult } from '../lib/core.js';
import { fridgeJson, fridgeJsonList, foodsByIds, listJson, EXPIRING_DAYS } from './views.js';
import { findFood } from './catalog.js';

const LOCATIONS = ['cool', 'freezer', 'other'];

export async function addEvent(actor, type, foodId, quantity, note = null) {
  await insert('stock_events', { ...scopeCols(actor), type, food_id: foodId, quantity: round3(quantity), actor_user_id: actor.id, note });
}

/** Thực thi fn một lần duy nhất cho mỗi Idempotency-Key (NFR10). */
export async function idempotent(actor, key, fn) {
  if (!key) return fn();
  const k = String(key).slice(0, 200);
  const prev = await one('SELECT response FROM idempotency_keys WHERE user_id = $1 AND key = $2', [actor.id, k]);
  if (prev) return prev.response;
  return tx(async () => {
    const res = await fn();
    await query('INSERT INTO idempotency_keys (user_id, key, response) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [actor.id, k, JSON.stringify(res)]);
    return res;
  });
}

async function itemById(actor, id, notFoundCode = '00213') {
  const iid = intId(id);
  if (!iid) fail(400, '00204', 'Vui lòng cung cấp id của item tủ lạnh');
  const [cond, p] = scopeSql(actor, '', 2);
  const it = await one(`SELECT * FROM fridge_items WHERE id = $1 AND ${cond}`, [iid, ...p]);
  if (!it) fail(404, notFoundCode, 'Mục tủ lạnh không tồn tại.');
  return it;
}
const itemJson = async (actor, it) => fridgeJson(it, (await foodsByIds([it.food_id])).get(it.food_id), actor.timezone);

/** Danh sách tủ lạnh: lọc, thống kê và phân trang ngay trong SQL (NFR08); số ngày còn lại tính theo múi giờ người dùng. */
export async function listFridge(actor, q = {}) {
  const [cond, p] = scopeSql(actor, 'fi', 1);
  const params = [...p, actor.timezone];
  const tz = `$${params.length}`;
  const days = `((fi.use_within AT TIME ZONE ${tz})::date - (now() AT TIME ZONE ${tz})::date)`;
  const [summary] = await query(
    `SELECT count(*)::int total,
            count(*) FILTER (WHERE fi.location = 'cool')::int cool,
            count(*) FILTER (WHERE fi.location = 'freezer')::int freezer,
            count(*) FILTER (WHERE fi.location = 'other')::int other,
            count(*) FILTER (WHERE ${days} > ${EXPIRING_DAYS})::int fresh,
            count(*) FILTER (WHERE ${days} BETWEEN 0 AND ${EXPIRING_DAYS})::int expiring,
            count(*) FILTER (WHERE ${days} < 0)::int expired
       FROM fridge_items fi WHERE ${cond}`,
    params,
  );
  const where = [cond];
  const kw = str(q.query ?? q.q)?.toLowerCase();
  if (kw) { params.push(`%${kw}%`); where.push(`lower(f.name) LIKE $${params.length}`); }
  if (q.location) { params.push(q.location); where.push(`fi.location = $${params.length}`); }
  if (!isBlank(q.expiringDays)) { params.push(Number(q.expiringDays) || 0); where.push(`${days} <= $${params.length}`); }
  const from = `FROM fridge_items fi JOIN foods f ON f.id = fi.food_id WHERE ${where.join(' AND ')}`;
  const pg = paginate(q, 50, 200);
  // Tham số múi giờ luôn được gửi nên câu đếm cũng phải dùng đến nó (PostgreSQL không nhận tham số thừa).
  const [{ n }] = await query(`SELECT count(*)::int n ${from} AND ${tz}::text IS NOT NULL`, params);
  const rows = await query(`SELECT fi.*, ${days} AS days_left ${from} ORDER BY fi.use_within, fi.id LIMIT ${pg.limit} OFFSET ${pg.offset}`, params);
  return ok('00228', 'Lấy danh sách đồ tủ lạnh thành công', {
    ...pageResult('items', await fridgeJsonList(rows, actor.timezone), n, pg),
    summary,
  });
}

export async function getFridgeItem(actor, id) {
  return ok('00237', 'Lấy item cụ thể thành công', { item: await itemJson(actor, await itemById(actor, id)) });
}

/** GET fridge/:foodName/ theo báo cáo: các mục của một thực phẩm (mục hết hạn sớm nhất ở đầu). */
export async function getFridgeByFoodName(actor, foodName) {
  if (isBlank(foodName)) fail(400, '00229', 'Vui lòng cung cấp tên thực phẩm');
  const f = await findFood(actor, foodName);
  if (!f) fail(404, '00230', 'Không tìm thấy thực phẩm với tên đã cung cấp');
  const [cond, p] = scopeSql(actor, '', 2);
  const rows = await query(`SELECT * FROM fridge_items WHERE food_id = $1 AND ${cond} ORDER BY use_within`, [f.id, ...p]);
  if (!rows.length) fail(404, '00234', 'Mục trong tủ lạnh liên kết với thực phẩm này chưa được tạo');
  const items = await fridgeJsonList(rows, actor.timezone);
  return ok('00237', 'Lấy item cụ thể thành công', { item: items[0], items });
}

/** Truy vấn mới cho AI: thực phẩm sắp hết hạn trong withinDays ngày (kể cả đã hết hạn). */
export async function findExpiring(actor, withinDays = 3) {
  const d = Math.max(1, Math.min(30, Number(withinDays) || 3));
  const [cond, p] = scopeSql(actor, '', 2);
  const rows = await query(`SELECT * FROM fridge_items WHERE use_within < now() + make_interval(days => $1::int) AND ${cond} ORDER BY use_within`, [d + 1, ...p]);
  const items = (await fridgeJsonList(rows, actor.timezone)).filter((i) => i.daysLeft <= d);
  return ok('00228', 'Lấy danh sách đồ sắp hết hạn thành công', { withinDays: d, items });
}

export async function createFridgeItem(actor, body) {
  const foodName = str(body.foodName);
  if (!foodName) fail(400, '00190', 'Vui lòng cung cấp một tên thực phẩm hợp lệ!');
  const useWithin = parseDate(body.useWithin);
  if (!useWithin) fail(400, '00191', "Vui lòng cung cấp một giá trị 'sử dụng trong khoảng' hợp lệ!");
  const q = num(body.quantity);
  if (!(q > 0)) fail(400, '00192', 'Vui lòng cung cấp một số lượng hợp lệ!');
  if (body.note != null && typeof body.note !== 'string') fail(400, '00193', 'Định dạng ghi chú không hợp lệ!');
  const location = body.location ?? 'cool';
  if (!LOCATIONS.includes(location)) fail(400, '00193', 'Vị trí lưu trữ không hợp lệ (cool, freezer, other)');
  const f = await findFood(actor, foodName);
  if (!f) fail(404, '00194', 'Thực phẩm không tồn tại.');
  return tx(async () => {
    const it = await insert('fridge_items', { ...scopeCols(actor), food_id: f.id, quantity: round3(q), use_within: useWithin, location, note: str(body.note) });
    await addEvent(actor, 'add', f.id, q);
    await audit(actor, 'fridge.create', 'fridge_item', it.id, { foodName: f.name, quantity: q });
    return ok('00202', 'Mục trong tủ lạnh được tạo thành công.', { item: await itemJson(actor, it), itemId: it.id }, 201);
  });
}

export async function updateFridgeItem(actor, body) {
  if (isBlank(body.itemId)) fail(400, '00204', 'Vui lòng cung cấp id của item tủ lạnh');
  const fields = ['newQuantity', 'newNote', 'newUseWithin', 'newFoodName', 'newLocation'];
  if (fields.every((k) => body[k] === undefined)) fail(400, '00204x', 'Vui lòng cung cấp ít nhất một trong các trường sau, newQuantity, newNote, newUseWithin');
  return tx(async () => {
    const it = await itemById(actor, body.itemId);
    if (!isBlank(body.version) && Number(body.version) !== it.version)
      fail(409, '00523', 'Mục này vừa được người khác cập nhật, dữ liệu đã được tải lại.');
    const patch = {};
    if (!isBlank(body.newQuantity)) {
      const q = num(body.newQuantity);
      if (!(q > 0)) fail(400, '00206', 'Vui lòng cung cấp một lượng hợp lệ!');
      if (round3(q) !== it.quantity) await addEvent(actor, 'adjust', it.food_id, q - it.quantity);
      patch.quantity = round3(q);
    }
    if (!isBlank(body.newUseWithin)) {
      const d = parseDate(body.newUseWithin);
      if (!d) fail(400, '00205', "Vui lòng cung cấp một giá trị 'sử dụng trong' hợp lệ!");
      patch.use_within = d;
    }
    if (body.newNote !== undefined) {
      if (body.newNote !== null && typeof body.newNote !== 'string') fail(400, '00207', 'Định dạng ghi chú mới không hợp lệ!');
      patch.note = str(body.newNote);
    }
    if (!isBlank(body.newLocation)) {
      if (!LOCATIONS.includes(body.newLocation)) fail(400, '00207', 'Vị trí lưu trữ không hợp lệ');
      patch.location = body.newLocation;
    }
    if (!isBlank(body.newFoodName)) {
      const f = await findFood(actor, body.newFoodName);
      if (!f) fail(404, '00214x', 'Tên thực phẩm mới không tồn tại');
      patch.food_id = f.id;
    }
    patch.version = it.version + 1;
    const row = await update('fridge_items', it.id, patch);
    await audit(actor, 'fridge.update', 'fridge_item', it.id, { fields: Object.keys(patch) });
    return ok('00216', 'Cập nhật mục tủ lạnh thành công.', { item: await itemJson(actor, row) });
  });
}

/** Xóa theo itemId (ứng dụng) hoặc foodName (API báo cáo - xóa mọi mục của thực phẩm đó). */
export async function deleteFridgeItem(actor, body) {
  let rows;
  if (!isBlank(body.itemId)) rows = [await itemById(actor, body.itemId)];
  else {
    if (isBlank(body.foodName)) fail(400, '00217', 'Vui lòng cung cấp tên thực phẩm');
    const f = await findFood(actor, body.foodName);
    if (!f) fail(404, '00218', 'Không tìm thấy thực phẩm với tên đã cung cấp');
    const [cond, p] = scopeSql(actor, '', 2);
    rows = await query(`SELECT * FROM fridge_items WHERE food_id = $1 AND ${cond}`, [f.id, ...p]);
    if (!rows.length) fail(404, '00221', 'Mục trong tủ lạnh liên kết với thực phẩm này chưa được tạo');
  }
  await tx(async () => {
    for (const it of rows) {
      await query('DELETE FROM fridge_items WHERE id = $1', [it.id]);
      await addEvent(actor, 'remove', it.food_id, it.quantity);
      await audit(actor, 'fridge.delete', 'fridge_item', it.id);
    }
  });
  return ok('00224', 'Xóa mục trong tủ lạnh thành công');
}

/** Dùng hoặc bỏ một phần thực phẩm; hết thì xóa mục. */
export async function consume(actor, body) {
  return tx(async () => {
    const it = await itemById(actor, body.itemId);
    if (!isBlank(body.version) && Number(body.version) !== it.version)
      fail(409, '00523', 'Mục này vừa được người khác cập nhật, dữ liệu đã được tải lại.');
    const q = num(body.quantity);
    if (!(q > 0)) fail(400, '00206', 'Vui lòng cung cấp một lượng hợp lệ!');
    if (q > it.quantity + 1e-9) fail(400, '00206', `Chỉ còn ${it.quantity} trong tủ lạnh.`);
    const type = body.type === 'discard' ? 'discard' : 'consume';
    await addEvent(actor, type, it.food_id, q, str(body.note));
    const left = round3(it.quantity - q);
    await audit(actor, `fridge.${type}`, 'fridge_item', it.id, { quantity: q });
    if (left <= 0) {
      await query('DELETE FROM fridge_items WHERE id = $1', [it.id]);
      return ok('00216', 'Đã dùng hết, mục đã được xóa khỏi tủ lạnh.', { item: null });
    }
    const row = await update('fridge_items', it.id, { quantity: left, version: it.version + 1 });
    return ok('00216', 'Đã ghi nhận.', { item: await itemJson(actor, row) });
  });
}

/** Cất các mục đã mua của một danh sách vào tủ lạnh. */
export async function addFromPurchase(actor, body, idemKey) {
  return idempotent(actor, idemKey, () =>
    tx(async () => {
      const [cond, p] = scopeSql(actor, '', 2);
      const list = await one(`SELECT * FROM shopping_lists WHERE id = $1 AND ${cond}`, [intId(body.listId), ...p]);
      if (!list) fail(404, '00260', 'Không tìm thấy danh sách mua sắm');
      for (const x of body.items || []) {
        const t = await one('SELECT * FROM shopping_tasks WHERE id = $1 AND list_id = $2', [intId(x.itemId), list.id]);
        if (!t) fail(404, '00296', 'Không tìm thấy nhiệm vụ với ID đã cung cấp');
        if (t.status !== 'bought') fail(400, '00508', 'Mục này chưa được mua hoặc đã cất vào tủ lạnh.');
        const qty = t.purchased_quantity ?? t.quantity;
        const location = LOCATIONS.includes(x.location) ? x.location : 'cool';
        await insert('fridge_items', {
          ...scopeCols(actor),
          food_id: t.food_id,
          quantity: qty,
          use_within: parseDate(x.useWithin) ?? new Date(Date.now() + 3 * 86400000),
          location,
          note: str(x.note),
          purchased_at: t.purchased_at,
        });
        await addEvent(actor, 'add', t.food_id, qty);
        await update('shopping_tasks', t.id, { status: 'in_fridge' });
      }
      await audit(actor, 'fridge.from_purchase', 'shopping_list', list.id, { count: (body.items || []).length });
      return ok('00202', 'Đã cất vào tủ lạnh', { list: await listJson(list) });
    }),
  );
}
