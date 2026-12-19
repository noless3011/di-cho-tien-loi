// FoodService + quản trị danh mục/đơn vị.
import { query, one, insert, update, tx } from '../db/index.js';
import { fail, ok, audit, isBlank, str, norm, paginate, pageResult } from '../lib/core.js';
import { FOOD_SELECT, foodJson } from './views.js';

// ======================= Danh mục & đơn vị (admin/*) =======================
const KINDS = {
  category: {
    table: 'categories', fk: 'category_id', key: 'categories', field: 'name',
    c: { list: '00129', cMissing: '00131', cDup: '00132', cOk: '00135', eMissing: '00136', eSame: '00137', eNotFound: '00138', eDup: '00138x', eOk: '00141', dMissing: '00142', dNotFound: '00143', dOk: '00146' },
    label: 'category',
  },
  unit: {
    table: 'units', fk: 'unit_id', key: 'units', field: 'unitName',
    c: { list: '00110', cMissing: '00112', cDup: '00113', cOk: '00116', eMissing: '00117', eSame: '00118', eNotFound: '00119', eDup: '00113', eOk: '00122', dMissing: '00123', dNotFound: '00125', dOk: '00128' },
    label: 'đơn vị',
  },
};
const byName = (table, name) => one(`SELECT * FROM ${table} WHERE lower(btrim(name)) = lower(btrim($1))`, [name]);

export async function listCatalog(kind) {
  const k = KINDS[kind];
  const rows = await query(`SELECT id, name FROM ${k.table} ORDER BY name`);
  return ok(k.c.list, `Lấy các ${k.label} thành công`, { [k.key]: rows });
}

export async function createCatalog(actor, kind, body) {
  const k = KINDS[kind];
  const name = str(body[k.field] ?? body.name);
  if (!name) fail(400, k.c.cMissing, `Thiếu thông tin tên của ${k.label}`);
  if (name.length > 100) fail(400, k.c.cMissing, 'Tên quá dài (tối đa 100 ký tự)');
  if (await byName(k.table, name)) fail(409, k.c.cDup, `Đã tồn tại ${k.label} có tên này`);
  const row = await insert(k.table, { name });
  await audit(actor, `admin.${kind}.create`, kind, row.id, { name });
  return ok(k.c.cOk, `Tạo ${k.label} thành công`, { [kind]: row }, 201);
}

export async function renameCatalog(actor, kind, body) {
  const k = KINDS[kind];
  const oldName = str(body.oldName), newName = str(body.newName);
  if (!oldName || !newName) fail(400, k.c.eMissing, 'Thiếu thông tin name cũ, name mới');
  if (norm(oldName) === norm(newName)) fail(400, k.c.eSame, 'Tên cũ trùng với tên mới');
  const row = await byName(k.table, oldName);
  if (!row) fail(404, k.c.eNotFound, `Không tìm thấy ${k.label} với tên cung cấp`);
  if (await byName(k.table, newName)) fail(409, k.c.eDup, 'Tên mới đã tồn tại');
  await update(k.table, row.id, { name: newName });
  await audit(actor, `admin.${kind}.update`, kind, row.id, { oldName, newName });
  return ok(k.c.eOk, `Sửa đổi ${k.label} thành công`);
}

export async function deleteCatalog(actor, kind, body) {
  const k = KINDS[kind];
  const name = str(body[k.field] ?? body.name);
  if (!name) fail(400, k.c.dMissing, `Thiếu thông tin tên của ${k.label}`);
  const row = await byName(k.table, name);
  if (!row) fail(404, k.c.dNotFound, `Không tìm thấy ${k.label} với tên cung cấp`);
  if (await one(`SELECT 1 FROM foods WHERE ${k.fk} = $1 LIMIT 1`, [row.id])) fail(409, '00506', `Đang có thực phẩm sử dụng ${k.label} này, không thể xóa`);
  await query(`DELETE FROM ${k.table} WHERE id = $1`, [row.id]);
  await audit(actor, `admin.${kind}.delete`, kind, row.id, { name });
  return ok(k.c.dOk, `Xóa ${k.label} thành công`);
}

// ======================= Thực phẩm =======================
/** Thực phẩm người dùng nhìn thấy: danh mục chung (group_id NULL) + thực phẩm của nhóm mình. */
function visibleSql(actor, idx) {
  return actor.group_id ? [`(f.group_id IS NULL OR f.group_id = $${idx})`, [actor.group_id]] : ['f.group_id IS NULL', []];
}

/** Tìm thực phẩm theo tên trong phạm vi người dùng nhìn thấy. */
export async function findFood(actor, name) {
  if (isBlank(name)) return null;
  const [cond, params] = visibleSql(actor, 2);
  return one(`${FOOD_SELECT} WHERE lower(btrim(f.name)) = lower(btrim($1)) AND ${cond}`, [name, ...params]);
}
export async function findFoodById(actor, id) {
  const [cond, params] = visibleSql(actor, 2);
  return one(`${FOOD_SELECT} WHERE f.id = $1 AND ${cond}`, [id, ...params]);
}

/** Quyền sửa/xóa: thực phẩm của nhóm -> thành viên nhóm; thực phẩm chung -> quản trị hệ thống hoặc người tạo. */
function canEditFood(actor, f) {
  if (f.group_id) return f.group_id === actor.group_id;
  return actor.system_role === 'admin' || f.created_by === actor.id;
}

export async function listFoods(actor, q = {}) {
  const [cond, params] = visibleSql(actor, 1);
  const where = [cond];
  const p = [...params];
  const keyword = str(q.q ?? q.keyword);
  if (keyword) {
    p.push(`%${keyword.toLowerCase()}%`);
    where.push(`lower(f.name) LIKE $${p.length}`);
  }
  if (q.categoryId) {
    p.push(Number(q.categoryId));
    where.push(`f.category_id = $${p.length}`);
  }
  const pg = paginate(q, 50, 200);
  const w = where.join(' AND ');
  const [{ total }] = await query(`SELECT count(*)::int total FROM foods f WHERE ${w}`, p);
  const rows = await query(`${FOOD_SELECT} WHERE ${w} ORDER BY f.name LIMIT ${pg.limit} OFFSET ${pg.offset}`, p);
  return ok('00188', 'Lấy danh sách thực phẩm thành công', pageResult('foods', rows.map(foodJson), total, pg));
}

export async function createFood(actor, body, imageUrl) {
  const name = str(body.name), category = str(body.foodCategoryName), unit = str(body.unitName);
  if (!name && !category && !unit) fail(400, '00147', 'Vui lòng cung cấp tất cả các trường bắt buộc!');
  if (!name || name.length > 150) fail(400, '00148', 'Vui lòng cung cấp tên của thực phẩm hợp lệ!');
  if (!category) fail(400, '00149', 'Vui lòng cung cấp tên của category của thực phẩm');
  if (!unit) fail(400, '00150', 'Vui lòng cung cấp tên đơn vị đo của thực phẩm');
  if (await one('SELECT 1 FROM foods WHERE lower(btrim(name)) = lower(btrim($1))', [name])) fail(409, '00151', 'Đã tồn tại thức ăn với tên này');
  const u = await byName('units', unit);
  if (!u) fail(404, '00153', 'Không tìm thấy đơn vị với tên cung cấp');
  const c = await byName('categories', category);
  if (!c) fail(404, '00155', 'Không tìm thấy category với tên cung cấp');
  const f = await insert('foods', { name, category_id: c.id, unit_id: u.id, group_id: actor.group_id ?? null, created_by: actor.id, image_url: imageUrl ?? null });
  await audit(actor, 'food.create', 'food', f.id, { name });
  return ok('00160', 'Tạo thực phẩm thành công', { food: foodJson(await one(`${FOOD_SELECT} WHERE f.id = $1`, [f.id])) }, 201);
}

export async function updateFood(actor, body, imageUrl) {
  const name = str(body.name);
  if (!name) fail(400, '00162', 'Vui lòng cung cấp tên thực phẩm hợp lệ!');
  if (isBlank(body.newName) && isBlank(body.newCategory) && isBlank(body.newUnit) && !imageUrl)
    fail(400, '00163', 'Vui lòng cung cấp ít nhất một trong các trường sau, newName, newCategory, newUnit');
  const f = await findFood(actor, name);
  if (!f) fail(404, '00167', 'Thực phẩm với tên đã cung cấp không tồn tại');
  if (!canEditFood(actor, f)) fail(403, '00167x', 'Bạn không có quyền chỉnh sửa');
  const patch = {};
  if (!isBlank(body.newName)) {
    const nn = str(body.newName);
    if (nn.length > 150) fail(400, '00166', 'Vui lòng cung cấp một tên mới hợp lệ cho thực phẩm');
    const dup = await one('SELECT id FROM foods WHERE lower(btrim(name)) = lower(btrim($1))', [nn]);
    if (dup && dup.id !== f.id) fail(409, '00173', 'Một thực phẩm với tên này đã tồn tại');
    patch.name = nn;
  }
  if (!isBlank(body.newCategory)) {
    const c = await byName('categories', body.newCategory);
    if (!c) fail(404, '00171', 'Không tìm thấy danh mục với tên đã cung cấp');
    patch.category_id = c.id;
  }
  if (!isBlank(body.newUnit)) {
    const u = await byName('units', body.newUnit);
    if (!u) fail(404, '00169', 'Không tìm thấy đơn vị với tên đã cung cấp');
    patch.unit_id = u.id;
  }
  if (imageUrl) patch.image_url = imageUrl;
  await update('foods', f.id, patch);
  await audit(actor, 'food.update', 'food', f.id, { name, ...body.newName && { newName: body.newName } });
  return ok('00178', 'Thành công', { food: foodJson(await one(`${FOOD_SELECT} WHERE f.id = $1`, [f.id])) });
}

export async function deleteFood(actor, body) {
  const name = str(body.name);
  if (!name) fail(400, '00179', 'Vui lòng cung cấp tên thực phẩm');
  const f = await findFood(actor, name);
  if (!f) fail(404, '00180', 'Không tìm thấy thực phẩm với tên đã cung cấp');
  if (!canEditFood(actor, f)) fail(403, '00181', 'Bạn không có quyền');
  const used = await one(
    `SELECT 1 WHERE EXISTS (SELECT 1 FROM fridge_items WHERE food_id = $1) OR EXISTS (SELECT 1 FROM recipes WHERE food_id = $1)
        OR EXISTS (SELECT 1 FROM recipe_ingredients WHERE food_id = $1) OR EXISTS (SELECT 1 FROM shopping_tasks WHERE food_id = $1 AND status = 'pending')
        OR EXISTS (SELECT 1 FROM meal_plans WHERE food_id = $1)`,
    [f.id],
  );
  if (used) fail(409, '00507', 'Thực phẩm đang được dùng trong tủ lạnh, công thức, kế hoạch hoặc danh sách mua sắm');
  await tx(async () => {
    await query('DELETE FROM shopping_tasks WHERE food_id = $1', [f.id]);
    await query('DELETE FROM foods WHERE id = $1', [f.id]);
    await audit(actor, 'food.delete', 'food', f.id, { name: f.name });
  });
  return ok('00184', 'Xóa thực phẩm thành công');
}
