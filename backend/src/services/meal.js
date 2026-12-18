// MealService + RecipeService: kế hoạch bữa ăn, công thức, kiểm tra nguyên liệu và gợi ý món.
import sanitizeHtml from 'sanitize-html';
import { query, one, insert, update, tx } from '../db/index.js';
import { fail, ok, audit, isLeader, scopeCols, scopeSql, isBlank, str, num, round3, parseDate, intId, paginate, pageResult, ymdInTz } from '../lib/core.js';
import { mealJson, mealJsonMany, recipeJson, recipeJsonMany, foodRef, foodsByIds, listJson, daysLeft, EXPIRING_DAYS } from './views.js';
import { findFood, findFoodById } from './catalog.js';

export const PERIODS = ['sáng', 'trưa', 'tối'];
const PERIOD_HOUR = { 'sáng': 7, 'trưa': 12, 'tối': 18 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_QUANTITY = 999_999_999; // giới hạn của cột NUMERIC(12,3)

/** Phần ngày 'YYYY-MM-DD' của chuỗi nếu có thật trên lịch, ngược lại null ('abc', '2026-02-31'). */
function calendarDate(v) {
  const s = String(v).slice(0, 10);
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}
function requireDate(v) {
  return calendarDate(v) ?? fail(400, '00315', 'Ngày không hợp lệ, cần dạng YYYY-MM-DD');
}
/** ID nguyên dương trong khoảng an toàn (số quá lớn làm tràn BIGINT của PostgreSQL). */
const safeId = (v) => (Number.isSafeInteger(intId(v)) ? intId(v) : null);

const cleanHtml = (html) =>
  sanitizeHtml(String(html ?? ''), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2']),
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt'] },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: { img: ['http', 'https', 'data'] }, // ảnh nhúng được phép, liên kết data: thì không
  });

/** timestamp -> {plan_date, planned_at}. Chuỗi 'YYYY-MM-DD' được hiểu là ngày theo lịch của người dùng. */
function planTime(actor, ts, period) {
  if (DATE_RE.test(String(ts))) {
    const d = calendarDate(ts);
    if (!d) return null;
    return { plan_date: d, planned_at: new Date(`${d}T${String(PERIOD_HOUR[period] ?? 12).padStart(2, '0')}:00:00Z`) };
  }
  const t = parseDate(ts);
  if (!t) return null;
  return { plan_date: ymdInTz(t, actor.timezone), planned_at: t };
}

async function recipeById(actor, id, codes = { missing: '00372', notFound: '00373' }) {
  const rid = safeId(id);
  if (!rid) fail(400, codes.missing, 'Vui lòng cung cấp một ID công thức hợp lệ');
  const [cond, p] = scopeSql(actor, '', 2);
  const r = await one(`SELECT * FROM recipes WHERE id = $1 AND ${cond}`, [rid, ...p]);
  if (!r) fail(404, codes.notFound, 'Không tìm thấy công thức với ID đã cung cấp');
  return r;
}

async function planById(actor, id, codes) {
  const pid = safeId(id);
  if (!pid) fail(400, codes.missing, 'Vui lòng cung cấp một ID kế hoạch hợp lệ');
  const [cond, p] = scopeSql(actor, '', 2);
  const m = await one(`SELECT * FROM meal_plans WHERE id = $1 AND ${cond}`, [pid, ...p]);
  if (!m) fail(404, codes.notFound, 'Không tìm thấy kế hoạch với ID đã cung cấp');
  return m;
}

// ======================= Kế hoạch bữa ăn =======================
export async function listMeals(actor, q = {}) {
  const [cond, p] = scopeSql(actor, '', 1);
  const where = [cond];
  const params = [...p];
  const from = q.date ?? q.from, to = q.date ?? q.to;
  if (from) { params.push(requireDate(from)); where.push(`plan_date >= $${params.length}`); }
  if (to) { params.push(requireDate(to)); where.push(`plan_date <= $${params.length}`); }
  const rows = await query(
    `SELECT * FROM meal_plans WHERE ${where.join(' AND ')}
      ORDER BY plan_date, CASE meal_name WHEN 'sáng' THEN 1 WHEN 'trưa' THEN 2 ELSE 3 END, id`,
    params,
  );
  return ok('00348', 'Lấy danh sách thành công', { mealPlans: await mealJsonMany(rows) });
}

export async function createMeal(actor, body) {
  const period = body.period ?? body.name;
  const ts = body.timestamp ?? body.date;
  if (isBlank(body.recipeId) && isBlank(body.foodName)) fail(400, '00313', 'Vui lòng cung cấp tất cả các trường bắt buộc');
  if (isBlank(ts)) fail(400, '00315', 'Vui lòng cung cấp một dấu thời gian hợp lệ');
  if (!PERIODS.includes(period)) fail(400, '00316', 'Vui lòng cung cấp một tên hợp lệ cho bữa ăn: sáng, trưa, tối');
  const time = planTime(actor, ts, period);
  if (!time) fail(400, '00315', 'Vui lòng cung cấp một dấu thời gian hợp lệ');
  if (!isLeader(actor)) fail(403, '00319', 'Người dùng không phải là quản trị viên nhóm');
  let foodId, recipeId = null;
  if (!isBlank(body.recipeId)) {
    const r = await recipeById(actor, body.recipeId, { missing: '00313', notFound: '00373' });
    recipeId = r.id;
    foodId = r.food_id;
  } else {
    if (typeof body.foodName !== 'string') fail(400, '00314', 'Vui lòng cung cấp một tên thực phẩm hợp lệ');
    const f = await findFood(actor, body.foodName);
    if (!f) fail(404, '00317', 'Không tìm thấy thực phẩm với tên đã cung cấp');
    foodId = f.id;
  }
  const m = await insert('meal_plans', { ...scopeCols(actor), food_id: foodId, recipe_id: recipeId, meal_name: period, ...time });
  await audit(actor, 'meal.create', 'meal_plan', m.id, { date: time.plan_date, period });
  return ok('00322', 'Thêm kế hoạch bữa ăn thành công', { plan: await mealJson(m), planId: m.id }, 201);
}

export async function updateMeal(actor, body) {
  if (isBlank(body.planId)) fail(400, '00332', 'Vui lòng cung cấp một ID kế hoạch!');
  if (['newFoodName', 'newTimestamp', 'newName', 'newRecipeId'].every((k) => body[k] == null))
    fail(400, '00333', 'Vui lòng cung cấp ít nhất một trong các trường sau, newFoodName, newTimestamp, newName');
  const emptyField = (k) => body[k] != null && isBlank(body[k]); // có gửi nhưng để trống
  if (emptyField('newFoodName')) fail(400, '00334', 'Vui lòng cung cấp một tên thực phẩm mới hợp lệ!');
  if (emptyField('newTimestamp')) fail(400, '00335', 'Vui lòng cung cấp một dấu thời gian hợp lệ!');
  if (emptyField('newName')) fail(400, '00336', 'Vui lòng cung cấp một tên hợp lệ: sáng, trưa, tối!');
  if (!isLeader(actor)) fail(403, '00339', 'Người dùng không phải là quản trị viên nhóm');
  const m = await planById(actor, body.planId, { missing: '00332', notFound: '00337' });
  const patch = {};
  if (!isBlank(body.newName)) {
    if (PERIODS.includes(body.newName)) patch.meal_name = body.newName;
    else {
      // Ứng dụng có thể gửi tên công thức mới trong newName.
      const [cond, p] = scopeSql(actor, '', 2);
      const r = await one(`SELECT * FROM recipes WHERE lower(name) = lower($1) AND ${cond}`, [body.newName, ...p]);
      if (!r) fail(400, '00336', 'Vui lòng cung cấp một tên hợp lệ: sáng, trưa, tối!');
      Object.assign(patch, { recipe_id: r.id, food_id: r.food_id });
    }
  }
  if (!isBlank(body.newRecipeId)) {
    const r = await recipeById(actor, body.newRecipeId);
    Object.assign(patch, { recipe_id: r.id, food_id: r.food_id });
  }
  if (!isBlank(body.newFoodName)) {
    const f = await findFood(actor, body.newFoodName);
    if (!f) fail(404, '00341', 'Tên thực phẩm mới không tồn tại');
    if (f.id !== (patch.food_id ?? m.food_id)) Object.assign(patch, { food_id: f.id, recipe_id: null });
  }
  if (!isBlank(body.newTimestamp)) {
    const time = planTime(actor, body.newTimestamp, patch.meal_name ?? m.meal_name);
    if (!time) fail(400, '00335', 'Vui lòng cung cấp một dấu thời gian hợp lệ!');
    Object.assign(patch, time);
  }
  const row = await update('meal_plans', m.id, patch);
  await audit(actor, 'meal.update', 'meal_plan', m.id, { fields: Object.keys(patch) });
  return ok('00344', 'Cập nhật kế hoạch bữa ăn thành công', { plan: await mealJson(row) });
}

export async function deleteMeal(actor, body) {
  const id = body.planId ?? body.mealPlanId;
  if (isBlank(id)) fail(400, '00324', 'Vui lòng cung cấp một ID kế hoạch hợp lệ');
  if (!isLeader(actor)) fail(403, '00327', 'Người dùng không phải là quản trị viên nhóm');
  const m = await planById(actor, id, { missing: '00324', notFound: '00325' });
  await query('DELETE FROM meal_plans WHERE id = $1', [m.id]);
  await audit(actor, 'meal.delete', 'meal_plan', m.id);
  return ok('00330', 'Kế hoạch bữa ăn của bạn đã được xóa thành công');
}

// ======================= Nguyên liệu =======================
/** Lượng còn dùng được (chưa hết hạn) của từng thực phẩm trong phạm vi người dùng. */
async function stockMap(actor) {
  const [cond, p] = scopeSql(actor, '', 1);
  const rows = await query(`SELECT food_id, quantity, use_within FROM fridge_items WHERE ${cond}`, p);
  const m = new Map();
  for (const r of rows) {
    const left = daysLeft(r.use_within, actor.timezone);
    if (left < 0) continue;
    const s = m.get(r.food_id) || { available: 0, expiringSoon: false };
    s.available = round3(s.available + r.quantity);
    if (left <= EXPIRING_DAYS) s.expiringSoon = true;
    m.set(r.food_id, s);
  }
  return m;
}

function ingredientStatus(stock, food, required) {
  const s = stock.get(food?.id) || { available: 0, expiringSoon: false };
  const enough = required == null ? s.available > 0 : s.available >= required;
  const missing = enough ? 0 : required == null ? 1 : round3(required - s.available);
  return { food: foodRef(food), requiredQuantity: required, availableQuantity: s.available, missingQuantity: missing, enough, expiringSoon: s.expiringSoon };
}

/** Tổng nguyên liệu của một kế hoạch hoặc mọi kế hoạch trong một ngày. Kế hoạch không có công thức cần chính thực phẩm đó. */
async function ingredientsFor(actor, q) {
  let plans;
  if (!isBlank(q.planId)) plans = [await planById(actor, q.planId, { missing: '00324', notFound: '00325' })];
  else {
    if (isBlank(q.date)) fail(400, '00315', 'Vui lòng cung cấp planId hoặc date');
    const [cond, p] = scopeSql(actor, '', 2);
    plans = await query(`SELECT * FROM meal_plans WHERE plan_date = $1 AND ${cond}`, [requireDate(q.date), ...p]);
  }
  const need = new Map(); // food_id -> quantity | null (không rõ lượng)
  const add = (fid, qty) => {
    if (!need.has(fid)) return need.set(fid, qty);
    const prev = need.get(fid);
    need.set(fid, prev == null || qty == null ? prev ?? qty : round3(prev + qty));
  };
  for (const p of plans) {
    const ings = p.recipe_id ? await query('SELECT food_id, quantity FROM recipe_ingredients WHERE recipe_id = $1', [p.recipe_id]) : [];
    ings.forEach((i) => add(i.food_id, i.quantity));
    // Công thức cũ có thể chưa lưu nguyên liệu chính trong recipe_ingredients.
    if (!ings.some((i) => i.food_id === p.food_id)) add(p.food_id, null);
  }
  const foods = await foodsByIds([...need.keys()]);
  const stock = await stockMap(actor);
  return [...need].map(([fid, qty]) => ingredientStatus(stock, foods.get(fid), qty));
}

export const mealIngredients = async (actor, q) => ok('00348', 'Lấy danh sách nguyên liệu thành công', { ingredients: await ingredientsFor(actor, q) });

export async function missingToShopping(actor, body) {
  if (!isLeader(actor)) fail(403, '00258', 'Người dùng không phải là quản trị viên nhóm');
  const missing = (await ingredientsFor(actor, body)).filter((i) => !i.enough);
  if (!missing.length) return ok('00287', 'Đã đủ nguyên liệu', { list: null });
  return tx(async () => {
    let list;
    if (!isBlank(body.listId)) {
      const [cond, p] = scopeSql(actor, '', 2);
      list = await one(`SELECT * FROM shopping_lists WHERE id = $1 AND ${cond}`, [safeId(body.listId), ...p]);
      if (!list) fail(404, '00260', 'Không tìm thấy danh sách mua sắm');
    } else {
      list = await insert('shopping_lists', {
        ...scopeCols(actor), name: str(body.newListName) || `Nguyên liệu ${body.date || 'bữa ăn'}`, shopping_date: body.date ? calendarDate(body.date) : null, created_by: actor.id,
      });
    }
    for (const m of missing) {
      const ex = await one(`SELECT * FROM shopping_tasks WHERE list_id = $1 AND food_id = $2 AND status = 'pending'`, [list.id, m.food.id]);
      if (ex) await update('shopping_tasks', ex.id, { quantity: Math.max(ex.quantity, m.missingQuantity) });
      else await insert('shopping_tasks', { list_id: list.id, food_id: m.food.id, quantity: m.missingQuantity });
    }
    await query('UPDATE shopping_lists SET completed_at = NULL WHERE id = $1', [list.id]);
    await audit(actor, 'meal.missing_to_shopping', 'shopping_list', list.id, { count: missing.length });
    return ok('00287', 'Đã thêm nguyên liệu thiếu vào danh sách', { list: await listJson(list) });
  });
}

// ======================= Công thức =======================
/** Danh sách nguyên liệu gửi lên -> Map(food_id -> quantity|null). Nguyên liệu chính luôn có mặt, không ghi lượng thì là "cần có". */
async function parseIngredients(actor, arr, mainFoodId) {
  if (arr == null) return null;
  if (!Array.isArray(arr)) fail(400, '00349', 'ingredients phải là một mảng');
  const out = new Map();
  for (const i of arr) {
    const f = await findFood(actor, i?.foodName);
    if (!f) fail(404, '00354', `Không tìm thấy thực phẩm "${i?.foodName}"`);
    const q = num(i.quantity);
    if (Number.isNaN(q) || (q != null && (round3(q) <= 0 || q > MAX_QUANTITY))) fail(400, '00349', `Số lượng của "${f.name}" không hợp lệ`);
    out.set(f.id, q == null ? null : round3(q));
  }
  if (!out.has(mainFoodId)) out.set(mainFoodId, null);
  return out;
}
async function saveIngredients(recipeId, map) {
  await query('DELETE FROM recipe_ingredients WHERE recipe_id = $1', [recipeId]);
  for (const [fid, q] of map) await insert('recipe_ingredients', { recipe_id: recipeId, food_id: fid, quantity: q });
}

export async function listRecipes(actor, q = {}) {
  const [cond, p] = scopeSql(actor, 'r', 1);
  const where = [cond];
  const params = [...p];
  if (!isBlank(q.q)) {
    // Tìm theo tên món, mô tả hoặc tên nguyên liệu chính; ký tự %, _ người dùng gõ được hiểu là chữ thường.
    params.push(`%${str(q.q).toLowerCase().replace(/[\\%_]/g, '\\$&')}%`);
    const k = `$${params.length}`;
    where.push(`(lower(r.name) LIKE ${k} OR lower(r.description) LIKE ${k} OR EXISTS (SELECT 1 FROM foods f WHERE f.id = r.food_id AND lower(f.name) LIKE ${k}))`);
  }
  if (!isBlank(q.foodId)) {
    params.push(safeId(q.foodId) ?? fail(400, '00350', 'Vui lòng cung cấp một ID thực phẩm hợp lệ'));
    where.push(`(r.food_id = $${params.length} OR EXISTS (SELECT 1 FROM recipe_ingredients i WHERE i.recipe_id = r.id AND i.food_id = $${params.length}))`);
  }
  const w = where.join(' AND ');
  const pg = paginate(q, 20, 100);
  const [{ total }] = await query(`SELECT count(*)::int total FROM recipes r WHERE ${w}`, params);
  const rows = await query(`SELECT r.* FROM recipes r WHERE ${w} ORDER BY r.name LIMIT ${pg.limit} OFFSET ${pg.offset}`, params);
  return ok('00378', 'Lấy các công thức thành công', pageResult('recipes', await recipeJsonMany(rows), total, pg));
}

/** Chi tiết công thức, kèm số bữa ăn đang dùng để ứng dụng cảnh báo trước khi xóa. */
export async function getRecipe(actor, id) {
  const r = await recipeById(actor, id);
  const { n } = await one('SELECT count(*)::int n FROM meal_plans WHERE recipe_id = $1', [r.id]);
  return ok('00378', 'Thành công', { recipe: { ...(await recipeJson(r)), mealPlanCount: n } });
}

export async function suggestRecipes(actor, q = {}) {
  const [cond, p] = scopeSql(actor, '', 1);
  const recipes = await query(`SELECT * FROM recipes WHERE ${cond}`, p);
  const stock = await stockMap(actor);
  const jsons = await recipeJsonMany(recipes);
  let out = jsons.map((r) => {
    const needed = r.ingredients.some((i) => i.food.id === r.food.id) ? r.ingredients : [{ food: r.food, quantity: null }, ...r.ingredients];
    const ings = needed.map((i) => ingredientStatus(stock, { id: i.food.id, name: i.food.name, unit_name: i.food.unit, image_url: i.food.imageUrl }, i.quantity));
    const available = ings.filter((i) => i.enough).length;
    return {
      recipe: r, totalIngredients: ings.length, availableIngredients: available, canCook: available === ings.length,
      expiringIngredients: ings.filter((i) => i.expiringSoon).map((i) => i.food.name), ingredients: ings,
    };
  });
  if (q.onlyCookable === 'true' || q.onlyCookable === true) out = out.filter((x) => x.canCook);
  out.sort((a, b) => b.expiringIngredients.length - a.expiringIngredients.length
    || b.availableIngredients / (b.totalIngredients || 1) - a.availableIngredients / (a.totalIngredients || 1));
  return ok('00378', 'Gợi ý món ăn thành công', { suggestions: out });
}

export async function createRecipe(actor, body) {
  if (['foodName', 'name'].every((k) => isBlank(body[k]))) fail(400, '00349', 'Vui lòng cung cấp tất cả các trường bắt buộc');
  if (isBlank(body.foodName)) fail(400, '00350', 'Vui lòng cung cấp một tên thực phẩm hợp lệ');
  const name = str(body.name);
  if (!name || name.length > 150) fail(400, '00351', 'Vui lòng cung cấp một tên công thức hợp lệ');
  if (typeof body.description !== 'string' || isBlank(body.description)) fail(400, '00352', 'Vui lòng cung cấp một mô tả công thức hợp lệ');
  const html = typeof body.htmlContent === 'string' ? cleanHtml(body.htmlContent) : '';
  if (isBlank(html)) fail(400, '00353', 'Vui lòng cung cấp nội dung HTML công thức hợp lệ');
  const f = await findFood(actor, body.foodName);
  if (!f) fail(404, '00354', 'Không tìm thấy thực phẩm với tên đã cung cấp');
  const ings = await parseIngredients(actor, body.ingredients ?? [], f.id);
  return tx(async () => {
    const r = await insert('recipes', {
      ...scopeCols(actor), food_id: f.id, created_by: actor.id, name,
      description: str(body.description), html_content: html,
    });
    await saveIngredients(r.id, ings);
    await audit(actor, 'recipe.create', 'recipe', r.id, { name });
    return ok('00357', 'Thêm công thức nấu ăn thành công', { recipe: await recipeJson(r), recipeId: r.id }, 201);
  });
}

export async function updateRecipe(actor, body) {
  if (isBlank(body.recipeId)) fail(400, '00359', 'Vui lòng cung cấp một ID công thức!');
  const fields = ['newFoodName', 'newDescription', 'newHtmlContent', 'newName', 'newIngredients'];
  if (fields.every((k) => body[k] === undefined)) fail(400, '00360', 'Vui lòng cung cấp ít nhất một trong các trường sau, newFoodName, newDescription, newHtmlContent, newName');
  const r = await recipeById(actor, body.recipeId, { missing: '00359', notFound: '00365' });
  if (r.created_by !== actor.id && !isLeader(actor)) fail(403, '00017', 'Chỉ người tạo công thức hoặc trưởng nhóm được sửa.');
  const patch = {};
  if (body.newFoodName !== undefined) {
    if (isBlank(body.newFoodName)) fail(400, '00361', 'Vui lòng cung cấp một tên thực phẩm mới hợp lệ!');
    const f = await findFood(actor, body.newFoodName);
    if (!f) fail(404, '00367', 'Tên thực phẩm mới không tồn tại');
    patch.food_id = f.id;
  }
  if (body.newName !== undefined) {
    const n = str(body.newName);
    if (!n || n.length > 150) fail(400, '00364', 'Vui lòng cung cấp một tên công thức mới hợp lệ!');
    patch.name = n;
  }
  if (body.newDescription !== undefined) {
    if (typeof body.newDescription !== 'string' || isBlank(body.newDescription)) fail(400, '00362', 'Vui lòng cung cấp một mô tả mới hợp lệ!');
    patch.description = body.newDescription.trim();
  }
  if (body.newHtmlContent !== undefined) {
    const html = typeof body.newHtmlContent === 'string' ? cleanHtml(body.newHtmlContent) : '';
    if (isBlank(html)) fail(400, '00363', 'Vui lòng cung cấp nội dung HTML mới hợp lệ!');
    patch.html_content = html;
  }
  const ings = body.newIngredients !== undefined ? await parseIngredients(actor, body.newIngredients, patch.food_id ?? r.food_id) : null;
  const row = await tx(async () => {
    const out = await update('recipes', r.id, patch);
    if (ings) await saveIngredients(r.id, ings);
    if (out.food_id !== r.food_id) {
      if (!ings) {
        // Chỉ đổi nguyên liệu chính: bỏ nguyên liệu chính cũ nếu không ghi lượng, thêm nguyên liệu chính mới.
        await query('DELETE FROM recipe_ingredients WHERE recipe_id = $1 AND food_id = $2 AND quantity IS NULL', [r.id, r.food_id]);
        await query('INSERT INTO recipe_ingredients (recipe_id, food_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [r.id, out.food_id]);
      }
      await query('UPDATE meal_plans SET food_id = $2 WHERE recipe_id = $1', [r.id, out.food_id]);
    }
    await audit(actor, 'recipe.update', 'recipe', r.id, { fields: Object.keys(patch) });
    return out;
  });
  return ok('00370', 'Cập nhật công thức nấu ăn thành công', { recipe: await recipeJson(row) });
}

export async function deleteRecipe(actor, body) {
  if (isBlank(body.recipeId)) fail(400, '00372', 'Vui lòng cung cấp một ID công thức hợp lệ');
  const r = await recipeById(actor, body.recipeId);
  if (r.created_by !== actor.id && !isLeader(actor)) fail(403, '00017', 'Chỉ người tạo công thức hoặc trưởng nhóm được xóa.');
  return tx(async () => {
    const plans = await query('DELETE FROM meal_plans WHERE recipe_id = $1 RETURNING id', [r.id]);
    await query('DELETE FROM recipes WHERE id = $1', [r.id]);
    await audit(actor, 'recipe.delete', 'recipe', r.id, { name: r.name, deletedMealPlans: plans.length });
    return ok('00376', 'Công thức của bạn đã được xóa thành công', { deletedMealPlans: plans.length });
  });
}

export { findFoodById };
