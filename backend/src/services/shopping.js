// ShoppingService: danh sách đi chợ (shopping_lists) và nhiệm vụ mua (shopping_tasks).
import { query, one, insert, update, tx } from '../db/index.js';
import { fail, ok, audit, isLeader, scopeCols, scopeSql, isBlank, str, num, round3, parseDate, intId, paginate, pageResult, notify } from '../lib/core.js';
import { listJson, listJsonMany } from './views.js';
import { findFood } from './catalog.js';
import { addEvent, idempotent } from './pantry.js';

async function listById(actor, id, codes = { missing: '00251', notFound: '00260' }) {
  const lid = intId(id);
  if (!lid) fail(400, codes.missing, 'Vui lòng cung cấp id danh sách');
  const [cond, p] = scopeSql(actor, '', 2);
  const l = await one(`SELECT * FROM shopping_lists WHERE id = $1 AND ${cond}`, [lid, ...p]);
  if (!l) fail(404, codes.notFound, 'Không tìm thấy danh sách mua sắm');
  return l;
}

/** Người được giao phải là chính mình hoặc thành viên cùng nhóm. '' = bỏ giao. */
/** Tìm người được giao theo username; nếu không có thì thử khớp đúng tên hiển thị trong nhóm (duy nhất). */
async function resolveAssignee(actor, username, codes) {
  if (username === undefined || username === null) return undefined;
  const raw = String(username).trim().replace(/^@/, '');
  if (raw === '') return null;
  let u = await one(
    `SELECT u.id, u.name, gm.group_id FROM users u LEFT JOIN group_members gm ON gm.user_id = u.id WHERE lower(u.username) = lower($1)`,
    [raw],
  );
  // Người gọi (nhất là trợ lý AI) hay đưa tên hiển thị thay vì username: khớp theo tên trong nhóm của mình.
  if (!u && actor.group_id) {
    const byName = await query(
      `SELECT u.id, u.name, u.username, gm.group_id FROM group_members gm JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = $1 AND lower(u.name) = lower($2)`,
      [actor.group_id, raw],
    );
    if (byName.length === 1) u = byName[0];
    else if (byName.length > 1)
      fail(409, codes.notExist, `Có nhiều thành viên tên "${raw}", hãy dùng username: ${byName.map((m) => m.username).join(', ')}.`);
  }
  if (!u) {
    const names = actor.group_id
      ? (await query('SELECT u.username FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 AND u.username IS NOT NULL ORDER BY u.username', [actor.group_id])).map((m) => m.username)
      : [];
    fail(404, codes.notExist, `Tên người dùng được gán không tồn tại.${names.length ? ` Username thành viên trong nhóm: ${names.join(', ')}.` : ''}`);
  }
  if (u.id !== actor.id && (!actor.group_id || u.group_id !== actor.group_id))
    fail(403, codes.notMember, 'Truy cập không được ủy quyền. Bạn không có quyền gán danh sách mua sắm cho người dùng này.');
  return u;
}

async function refreshCompletion(listId) {
  await query(
    `UPDATE shopping_lists l SET completed_at = CASE
        WHEN EXISTS (SELECT 1 FROM shopping_tasks t WHERE t.list_id = l.id)
         AND NOT EXISTS (SELECT 1 FROM shopping_tasks t WHERE t.list_id = l.id AND t.status = 'pending')
        THEN COALESCE(l.completed_at, now()) ELSE NULL END
      WHERE l.id = $1`,
    [listId],
  );
}
const listOk = async (code, message, listId, extra = {}, status = 200) =>
  ok(code, message, { ...extra, list: await listJson(await one('SELECT * FROM shopping_lists WHERE id = $1', [listId])) }, status);

// ======================= Danh sách =======================
export async function listLists(actor, q = {}) {
  const [cond, p] = scopeSql(actor, '', 1);
  const rows = await query(`SELECT * FROM shopping_lists WHERE ${cond} ORDER BY created_at DESC`, p);
  let lists = await listJsonMany(rows);
  if (q.status === 'done') lists = lists.filter((l) => l.progress.done);
  if (q.status === 'open') lists = lists.filter((l) => !l.progress.done);
  if (q.assignedToMe === 'true' || q.assignedToMe === true) lists = lists.filter((l) => l.assignedTo?.id === actor.id);
  const pg = paginate(q, 20, 100);
  return ok('00292', 'Lấy danh sách các shopping list thành công', pageResult('lists', lists.slice(pg.offset, pg.offset + pg.limit), lists.length, pg));
}

export async function getList(actor, id) {
  return listOk('00292', 'Thành công', (await listById(actor, id)).id);
}

export async function createList(actor, body) {
  const name = str(body.name);
  if (!name) fail(400, '00239', 'Vui lòng cung cấp tên');
  if (name.length > 150) fail(400, '00239', 'Tên danh sách tối đa 150 ký tự');
  if (body.note != null && typeof body.note !== 'string') fail(400, '00241', 'Định dạng ghi chú không hợp lệ');
  let date = null;
  if (!isBlank(body.date)) {
    const d = parseDate(body.date);
    if (!d) fail(400, '00242', 'Định dạng ngày không hợp lệ');
    date = String(body.date).slice(0, 10);
  }
  if (!isLeader(actor)) fail(403, '00243', 'Truy cập không được ủy quyền. Bạn không có quyền.');
  const assignee = await resolveAssignee(actor, body.assignToUsername, { notExist: '00245', notMember: '00246' });
  return tx(async () => {
    const l = await insert('shopping_lists', {
      ...scopeCols(actor), name, note: str(body.note), shopping_date: date, assigned_user_id: assignee?.id ?? null, created_by: actor.id,
    });
    if (assignee && assignee.id !== actor.id)
      await notify(assignee.id, 'shopping', 'Bạn được giao đi chợ', `${actor.name} giao cho bạn danh sách "${name}".`, { listId: l.id });
    await audit(actor, 'shopping.create', 'shopping_list', l.id, { name });
    return listOk('00249', 'Danh sách mua sắm đã được tạo thành công.', l.id, { listId: l.id }, 201);
  });
}

export async function updateList(actor, body) {
  if (isBlank(body.listId)) fail(400, '00251', 'Vui lòng cung cấp id danh sách');
  if (['newName', 'newAssignToUsername', 'newNote', 'newDate'].every((k) => body[k] === undefined))
    fail(400, '00252', 'Vui lòng cung cấp ít nhất một trong những trường sau, newName, newAssignToUsername, newNote, newDate');
  if (!isLeader(actor)) fail(403, '00258', 'Người dùng không phải là quản trị viên nhóm');
  const l = await listById(actor, body.listId);
  const patch = {};
  if (body.newName !== undefined) {
    const n = str(body.newName);
    if (!n || n.length > 150) fail(400, '00253', 'Định dạng tên mới không hợp lệ');
    patch.name = n;
  }
  if (body.newNote !== undefined) {
    if (body.newNote !== null && typeof body.newNote !== 'string') fail(400, '00255', 'Định dạng ghi chú mới không hợp lệ');
    patch.note = str(body.newNote);
  }
  if (body.newDate !== undefined) {
    if (isBlank(body.newDate)) patch.shopping_date = null;
    else if (!parseDate(body.newDate)) fail(400, '00256', 'Định dạng ngày mới không hợp lệ');
    else patch.shopping_date = String(body.newDate).slice(0, 10);
  }
  let assignee;
  if (body.newAssignToUsername !== undefined) {
    if (body.newAssignToUsername !== null && typeof body.newAssignToUsername !== 'string') fail(400, '00254', 'Định dạng tên người được giao mới không hợp lệ');
    assignee = await resolveAssignee(actor, body.newAssignToUsername, { notExist: '00262', notMember: '00263' });
    patch.assigned_user_id = assignee?.id ?? null;
  }
  await tx(async () => {
    await update('shopping_lists', l.id, patch);
    if (assignee && assignee.id !== actor.id && assignee.id !== l.assigned_user_id)
      await notify(assignee.id, 'shopping', 'Bạn được giao đi chợ', `${actor.name} giao cho bạn danh sách "${patch.name ?? l.name}".`, { listId: l.id });
    await audit(actor, 'shopping.update', 'shopping_list', l.id, { fields: Object.keys(patch) });
  });
  return listOk('00266', 'Cập nhật danh sách mua sắm thành công', l.id);
}

export async function deleteList(actor, body) {
  if (isBlank(body.listId)) fail(400, '00268', 'Vui lòng cung cấp id danh sách');
  if (!isLeader(actor)) fail(403, '00270', 'Người dùng không phải là quản trị viên nhóm');
  const l = await listById(actor, body.listId, { missing: '00268', notFound: '00272' });
  await query('DELETE FROM shopping_lists WHERE id = $1', [l.id]);
  await audit(actor, 'shopping.delete', 'shopping_list', l.id, { name: l.name });
  return ok('00275', 'Xóa danh sách mua sắm thành công');
}

// ======================= Nhiệm vụ mua =======================
/** Thêm nhiều nhiệm vụ; mục lỗi được báo riêng. Không mục nào thành công -> lỗi với mã của mục đầu tiên. */
export async function addTasks(actor, body) {
  if (isBlank(body.listId)) fail(400, '00277', 'Vui lòng cung cấp một ID của danh sách');
  const arr = body.tasks ?? body.items;
  if (!Array.isArray(arr) || !arr.length) fail(400, '00278', 'Vui lòng cung cấp một mảng nhiệm vụ');
  if (arr.some((t) => !t || typeof t !== 'object' || isBlank(t.foodName))) fail(400, '00279', 'Vui lòng cung cấp một mảng nhiệm vụ với các trường hợp lệ');
  if (!isLeader(actor)) fail(403, '00281', 'Người dùng không phải là quản trị viên của nhóm');
  const l = await listById(actor, body.listId, { missing: '00277', notFound: '00283' });
  const created = [], failed = [];
  await tx(async () => {
    for (const t of arr) {
      const f = await findFood(actor, t.foodName);
      const q = num(t.quantity ?? 1);
      if (!f) failed.push({ foodName: t.foodName, code: '00285', message: 'Không tìm thấy thực phẩm với tên đã cung cấp' });
      else if (!(q > 0)) failed.push({ foodName: t.foodName, code: '00279', message: 'Số lượng phải lớn hơn 0' });
      else if (await one(`SELECT 1 FROM shopping_tasks WHERE list_id = $1 AND food_id = $2 AND status = 'pending'`, [l.id, f.id]))
        failed.push({ foodName: f.name, code: '00285x', message: 'Loại thức ăn này đã có trong danh sách rồi' });
      else {
        const row = await insert('shopping_tasks', { list_id: l.id, food_id: f.id, quantity: round3(q), note: str(t.note) });
        created.push({ id: row.id, taskId: row.id, foodName: f.name });
      }
    }
    await refreshCompletion(l.id);
    if (created.length) await audit(actor, 'shopping.add_tasks', 'shopping_list', l.id, { count: created.length });
  });
  const data = { created, failed, list: await listJson(await one('SELECT * FROM shopping_lists WHERE id = $1', [l.id])) };
  if (!created.length) fail(400, failed[0].code, failed.map((f) => `${f.foodName}: ${f.message}`).join('; '), data);
  return ok('00287', failed.length ? 'Thêm nhiệm vụ thành công (một số mục bị bỏ qua)' : 'Thêm nhiệm vụ thành công', data, 201);
}

async function taskById(actor, id, codes) {
  const tid = intId(id);
  if (!tid) fail(400, codes.missing, 'Vui lòng cung cấp một ID nhiệm vụ trong trường taskId');
  const [cond, p] = scopeSql(actor, 'l', 2);
  const t = await one(`SELECT t.* FROM shopping_tasks t JOIN shopping_lists l ON l.id = t.list_id WHERE t.id = $1 AND ${cond}`, [tid, ...p]);
  if (!t) fail(404, codes.notFound, 'Không tìm thấy nhiệm vụ với ID đã cung cấp');
  return t;
}

export async function updateTask(actor, body) {
  const id = body.taskId ?? body.itemId;
  if (isBlank(id)) fail(400, '00301', 'Vui lòng cung cấp một ID nhiệm vụ trong trường taskId');
  if (['newFoodName', 'newQuantity', 'newNote'].every((k) => body[k] === undefined))
    fail(400, '00302', 'Vui lòng cung cấp ít nhất một trong các trường sau, newFoodName, newQuantity');
  if (!isLeader(actor)) fail(403, '00307', 'Người dùng không phải là quản trị viên nhóm');
  const t = await taskById(actor, id, { missing: '00301', notFound: '00306' });
  if (t.status !== 'pending') fail(400, '00509', 'Mục đã mua, không thể sửa');
  const patch = {};
  if (body.newQuantity !== undefined) {
    const q = num(body.newQuantity);
    if (!(q > 0)) fail(400, '00304', 'Vui lòng cung cấp một newQuantity hợp lệ');
    patch.quantity = round3(q);
  }
  if (body.newNote !== undefined) patch.note = str(body.newNote);
  if (body.newFoodName !== undefined) {
    if (isBlank(body.newFoodName)) fail(400, '00303', 'Vui lòng cung cấp một newFoodName hợp lệ');
    const f = await findFood(actor, body.newFoodName);
    if (!f) fail(404, '00308', 'Không tìm thấy thực phẩm với tên đã cung cấp');
    if (f.id !== t.food_id && (await one(`SELECT 1 FROM shopping_tasks WHERE list_id = $1 AND food_id = $2 AND status = 'pending'`, [t.list_id, f.id])))
      fail(409, '00309', 'Thực phẩm này đã tồn tại trong danh sách mua hàng hiện tại');
    patch.food_id = f.id;
  }
  await update('shopping_tasks', t.id, patch);
  await audit(actor, 'shopping.update_task', 'shopping_task', t.id, { fields: Object.keys(patch) });
  return listOk('00312', 'Cập nhật nhiệm vụ thành công', t.list_id);
}

export async function deleteTask(actor, body) {
  const id = body.taskId ?? body.itemId;
  if (isBlank(id)) fail(400, '00294', 'Vui lòng cung cấp một ID nhiệm vụ trong trường taskId');
  if (!isLeader(actor)) fail(403, '00297', 'Người dùng không phải là quản trị viên nhóm');
  const t = await taskById(actor, id, { missing: '00294', notFound: '00296' });
  await tx(async () => {
    await query('DELETE FROM shopping_tasks WHERE id = $1', [t.id]);
    await refreshCompletion(t.list_id);
    await audit(actor, 'shopping.delete_task', 'shopping_task', t.id);
  });
  return ok('00299', 'Xóa nhiệm vụ thành công');
}

/** Xác nhận đã mua (trưởng nhóm hoặc người được giao); dùng Idempotency-Key để không ghi nhận hai lần. */
export async function purchase(actor, body, idemKey) {
  return idempotent(actor, idemKey, () =>
    tx(async () => {
      const l = await listById(actor, body.listId);
      if (!isLeader(actor) && l.assigned_user_id !== actor.id) fail(403, '00017', 'Truy cập bị từ chối. Bạn không có quyền truy cập.');
      for (const x of body.items || []) {
        const t = await one('SELECT * FROM shopping_tasks WHERE id = $1 AND list_id = $2', [intId(x.itemId ?? x.taskId), l.id]);
        if (!t) fail(404, '00296', 'Không tìm thấy nhiệm vụ với ID đã cung cấp');
        if (t.status !== 'pending') continue;
        const pq = num(x.purchasedQuantity);
        const qty = pq > 0 ? round3(pq) : t.quantity;
        await update('shopping_tasks', t.id, { status: 'bought', purchased_quantity: qty, purchased_by: actor.id, purchased_at: new Date() });
        await addEvent(actor, 'purchase', t.food_id, qty);
      }
      await refreshCompletion(l.id);
      await audit(actor, 'shopping.purchase', 'shopping_list', l.id, { count: (body.items || []).length });
      return listOk('00312', 'Đã xác nhận mua', l.id);
    }),
  );
}
