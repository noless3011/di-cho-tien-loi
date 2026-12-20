// Tool Registry (Bảng 32): mỗi công cụ gọi cùng Service với REST Controller.
// Không công cụ nào nhận user_id/group_id: danh tính luôn lấy từ người gửi tin nhắn.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { one, query } from '../db/index.js';
import { fail, intId, isLeader, ymdInTz } from '../lib/core.js';
import * as account from '../services/account.js';
import * as catalog from '../services/catalog.js';
import * as pantry from '../services/pantry.js';
import * as shopping from '../services/shopping.js';
import * as meal from '../services/meal.js';

// Tham số id có thể tham chiếu kết quả của hành động trước: "$action:88.listId".
const REF = { type: ['integer', 'string'], description: 'ID số, hoặc tham chiếu kết quả hành động trước dạng "$action:<actionId>.<field>"' };
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const nonEmpty = (description) => str(description, { minLength: 1 });
const qty = { type: 'number', exclusiveMinimum: 0, description: 'Số lượng theo đơn vị của thực phẩm' };
const date = str('Ngày dạng YYYY-MM-DD');
const dateTime = str('Thời điểm ISO 8601 (vd 2026-10-25T18:00:00+07:00) hoặc ngày YYYY-MM-DD');
const INGREDIENTS = { type: 'array', maxItems: 30, description: 'Nguyên liệu (thực phẩm đã khai báo, số lượng có thể bỏ trống)', items: S({ foodName: nonEmpty('Tên thực phẩm'), quantity: qty }, ['foodName']) };
const PERIOD = { type: 'string', enum: ['sáng', 'trưa', 'tối'], description: 'Bữa ăn' };

// ---- Rút gọn dữ liệu trả về cho LLM (không gửi trường thừa/nhạy cảm) ----
const fridgeItemLite = (i) => ({
  itemId: i.id, food: i.food?.name, quantity: i.quantity, unit: i.food?.unit?.name, useWithin: i.useWithin?.slice(0, 10),
  daysLeft: i.daysLeft, status: i.status, location: i.location, note: i.note || undefined,
});
const listLite = (l) => ({
  listId: l.id, name: l.name, note: l.note || undefined, date: l.shoppingDate || undefined, assignedTo: l.assignedTo?.username ?? null,
  done: l.progress.done,
  tasks: l.items.map((t) => ({ taskId: t.id, food: t.food?.name, quantity: t.quantity, unit: t.food?.unit?.name, status: t.status })),
});
const recipeLite = (r) => ({
  recipeId: r.id, name: r.name, mainFood: r.food?.name, description: r.description,
  ingredients: r.ingredients.map((i) => `${i.food.name}${i.quantity != null ? ` ${i.quantity} ${i.food.unit}` : ''}`),
});
const mealLite = (m) => ({ planId: m.id, date: m.date, meal: m.mealPeriod, food: m.food?.name, recipe: m.recipe?.name });


/**
 * Một số công cụ có tham số "chọn người trong gia đình": schema được dựng theo thành viên thật của nhóm
 * (enum + mô tả), để LLM chỉ điền giá trị hợp lệ thay vì đoán. Việc kiểm tra thật vẫn nằm ở Service.
 */
async function groupMemberChoices(actor) {
  if (!actor.group_id) return [];
  const rows = await query(
    `SELECT u.username, u.name, gm.role FROM group_members gm JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = $1 ORDER BY gm.joined_at, u.id`,
    [actor.group_id],
  );
  return rows.map((m) => ({ value: m.username || m.name, label: `${m.username || m.name} = ${m.name}${m.role === 'admin' ? ' (trưởng nhóm)' : ''}${m.username ? '' : ' (chưa đặt username)'}` }));
}
const withMemberEnum = (prop, { allowEmpty = false } = {}) => async (actor, schema) => {
  const members = await groupMemberChoices(actor);
  if (!members.length || !schema.properties[prop]) return schema;
  const p = schema.properties[prop];
  return {
    ...schema,
    properties: {
      ...schema.properties,
      [prop]: { type: 'string', enum: [...members.map((m) => m.value), ...(allowEmpty ? [''] : [])], description: `${p.description}. Chọn đúng một giá trị: ${members.map((m) => m.label).join('; ')}${allowEmpty ? '; "" = bỏ giao' : ''}` },
    },
  };
};

/** @type {Array<{name,description,riskLevel,requires?,inputSchema,dynamicSchema?,run,summary,compact?}>} */
const TOOLS = [
  // ============================== read ==============================
  {
    name: 'get_my_profile', riskLevel: 'read', description: 'Xem hồ sơ của người dùng hiện tại (tên, username, nhóm, vai trò).',
    inputSchema: S({}), run: (a) => account.getMe(a), summary: () => 'Xem hồ sơ của bạn',
    compact: (d) => ({ name: d.user.name, username: d.user.username, group: d.user.group, timezone: d.user.timezone }),
  },
  {
    name: 'get_group_members', riskLevel: 'read', requires: ['group_member'], description: 'Xem tên nhóm và danh sách thành viên (username, vai trò admin = trưởng nhóm).',
    inputSchema: S({}), run: (a) => account.getGroup(a), summary: () => 'Xem thành viên nhóm',
    compact: (d) => ({ group: d.group.name, members: d.group.members.map((m) => ({ name: m.name, username: m.username, role: m.role })) }),
  },
  {
    name: 'list_categories', riskLevel: 'read', description: 'Liệt kê các danh mục thực phẩm có trong hệ thống.',
    inputSchema: S({}), run: () => catalog.listCatalog('category'), summary: () => 'Xem danh mục thực phẩm',
    compact: (d) => d.categories.map((c) => c.name),
  },
  {
    name: 'list_units', riskLevel: 'read', description: 'Liệt kê các đơn vị đo có trong hệ thống.',
    inputSchema: S({}), run: () => catalog.listCatalog('unit'), summary: () => 'Xem đơn vị đo',
    compact: (d) => d.units.map((u) => u.name),
  },
  {
    name: 'list_foods', riskLevel: 'read', description: 'Tìm thực phẩm đã khai báo (tên, danh mục, đơn vị). Phải dùng đúng tên thực phẩm đã khai báo cho các công cụ khác.',
    inputSchema: S({ keyword: str('Từ khóa trong tên (tùy chọn)') }),
    run: (a, x) => catalog.listFoods(a, { q: x.keyword, limit: 200 }), summary: (x) => (x.keyword ? `Tìm thực phẩm "${x.keyword}"` : 'Xem danh sách thực phẩm'),
    compact: (d) => ({ total: d.total, foods: d.foods.map((f) => ({ foodId: f.id, name: f.name, category: f.category.name, unit: f.unit.name })) }),
  },
  {
    name: 'list_fridge_items', riskLevel: 'read', description: 'Xem toàn bộ thực phẩm đang có trong tủ lạnh, kèm số lượng và hạn dùng (daysLeft âm = đã hết hạn).',
    inputSchema: S({}), run: (a) => pantry.listFridge(a, { limit: 200 }), summary: () => 'Đang xem tủ lạnh...',
    compact: (d) => ({ summary: d.summary, items: d.items.map(fridgeItemLite) }),
  },
  {
    name: 'get_fridge_item', riskLevel: 'read', description: 'Xem các mục tủ lạnh của một thực phẩm.',
    inputSchema: S({ foodName: nonEmpty('Tên thực phẩm') }, ['foodName']),
    run: (a, x) => pantry.getFridgeByFoodName(a, x.foodName), summary: (x) => `Xem ${x.foodName} trong tủ lạnh`,
    compact: (d) => d.items.map(fridgeItemLite),
  },
  {
    name: 'find_expiring_items', riskLevel: 'read', description: 'Tìm thực phẩm trong tủ lạnh sẽ hết hạn trong withinDays ngày tới (bao gồm cả đồ đã hết hạn).',
    inputSchema: S({ withinDays: { type: 'integer', minimum: 1, maximum: 30, description: 'Số ngày (1-30)' } }, ['withinDays']),
    run: (a, x) => pantry.findExpiring(a, x.withinDays), summary: (x) => `Tìm đồ sắp hết hạn trong ${x.withinDays} ngày`,
    compact: (d) => d.items.map(fridgeItemLite),
  },
  {
    name: 'list_shopping_lists', riskLevel: 'read', description: 'Xem các danh sách đi chợ và nhiệm vụ mua trong từng danh sách.',
    inputSchema: S({ status: { type: 'string', enum: ['open', 'done', 'all'], description: 'Lọc theo trạng thái (mặc định all)' } }),
    run: (a, x) => shopping.listLists(a, { status: x.status === 'all' ? undefined : x.status, limit: 50 }), summary: () => 'Xem danh sách đi chợ',
    compact: (d) => d.lists.map(listLite),
  },
  {
    name: 'get_meal_plans', riskLevel: 'read', description: 'Xem kế hoạch bữa ăn của một ngày.',
    inputSchema: S({ date }, ['date']), run: (a, x) => meal.listMeals(a, { date: x.date }), summary: (x) => `Xem kế hoạch bữa ăn ngày ${x.date}`,
    compact: (d) => d.mealPlans.map(mealLite),
  },
  {
    name: 'get_recipes', riskLevel: 'read', description: 'Tìm công thức nấu ăn theo thực phẩm (foodId lấy từ list_foods) hoặc theo từ khóa tên món.',
    inputSchema: S({ foodId: { type: 'integer', minimum: 1 }, keyword: str('Từ khóa tên món') }),
    run: (a, x) => meal.listRecipes(a, { foodId: x.foodId, q: x.keyword, limit: 30 }), summary: () => 'Tìm công thức nấu ăn',
    compact: (d) => d.recipes.map(recipeLite),
  },
  {
    name: 'suggest_recipes', riskLevel: 'read', description: 'Gợi ý món có thể nấu từ đồ trong tủ lạnh, ưu tiên món dùng nguyên liệu sắp hết hạn; cho biết nguyên liệu còn thiếu.',
    inputSchema: S({ onlyCookable: { type: 'boolean', description: 'Chỉ lấy món đủ nguyên liệu' } }),
    run: (a, x) => meal.suggestRecipes(a, { onlyCookable: x.onlyCookable }), summary: () => 'Gợi ý món từ tủ lạnh',
    compact: (d) => d.suggestions.slice(0, 10).map((s) => ({
      recipeId: s.recipe.id, name: s.recipe.name, canCook: s.canCook, expiringIngredients: s.expiringIngredients,
      missing: s.ingredients.filter((i) => !i.enough).map((i) => ({ food: i.food.name, missingQuantity: i.missingQuantity, unit: i.food.unit })),
    })),
  },
  {
    name: 'read_attachment', riskLevel: 'read', description: 'Xem lại một ảnh người dùng đã gửi kèm (hóa đơn, ảnh tủ lạnh, ảnh món ăn) theo attachmentId.',
    inputSchema: S({ attachmentId: { type: 'integer', minimum: 1 } }, ['attachmentId']),
    run: readAttachment, summary: () => 'Đang xem ảnh đính kèm...',
  },

  // ============================== write ==============================
  {
    name: 'create_food', riskLevel: 'write', description: 'Khai báo một thực phẩm mới (tên duy nhất). Danh mục và đơn vị phải là tên có sẵn (list_categories, list_units).',
    inputSchema: S({ name: nonEmpty('Tên thực phẩm'), foodCategoryName: nonEmpty('Tên danh mục có sẵn'), unitName: nonEmpty('Tên đơn vị có sẵn') }, ['name', 'foodCategoryName', 'unitName']),
    run: (a, x) => catalog.createFood(a, x), summary: (x) => `Khai báo thực phẩm "${x.name}" (${x.foodCategoryName}, đơn vị ${x.unitName})`,
  },
  {
    name: 'update_food', riskLevel: 'write', description: 'Sửa tên, danh mục hoặc đơn vị của thực phẩm.',
    inputSchema: S({ name: nonEmpty('Tên hiện tại'), newName: str('Tên mới'), newCategory: str('Danh mục mới'), newUnit: str('Đơn vị mới') }, ['name']),
    run: (a, x) => catalog.updateFood(a, x), summary: (x) => `Sửa thực phẩm "${x.name}"${x.newName ? ` thành "${x.newName}"` : ''}`,
  },
  {
    name: 'create_fridge_item', riskLevel: 'write', description: 'Thêm một thực phẩm (đã khai báo) vào tủ lạnh.',
    inputSchema: S({
      foodName: nonEmpty('Tên thực phẩm đã khai báo'), quantity: qty, useWithin: dateTime,
      location: { type: 'string', enum: ['cool', 'freezer', 'other'], description: 'cool = ngăn mát, freezer = ngăn đông' },
      note: str('Ghi chú', { maxLength: 500 }),
    }, ['foodName', 'quantity', 'useWithin']),
    run: (a, x) => pantry.createFridgeItem(a, x), summary: (x) => `Thêm ${x.quantity} ${x.foodName} vào tủ lạnh, hạn ${String(x.useWithin).slice(0, 10)}`,
  },
  {
    name: 'update_fridge_item', riskLevel: 'write', description: 'Sửa số lượng, hạn dùng, ghi chú, vị trí hoặc thực phẩm của một mục tủ lạnh (itemId từ list_fridge_items).',
    inputSchema: S({
      itemId: REF, newQuantity: qty, newUseWithin: dateTime, newNote: str('Ghi chú mới', { maxLength: 500 }), newFoodName: str('Tên thực phẩm mới'),
      newLocation: { type: 'string', enum: ['cool', 'freezer', 'other'] },
    }, ['itemId']),
    run: (a, x) => pantry.updateFridgeItem(a, x), summary: (x) => `Cập nhật mục tủ lạnh #${x.itemId}${x.newQuantity ? `: số lượng ${x.newQuantity}` : ''}`,
  },
  {
    name: 'create_shopping_list', riskLevel: 'write', requires: ['group_leader'], description: 'Tạo danh sách đi chợ và, nếu người dùng nói rõ ai đi chợ, giao luôn cho một thành viên bằng cách chọn assignToUsername trong danh sách thành viên của nhóm. Thành viên được giao sẽ nhận thông báo.',
    inputSchema: S({ name: nonEmpty('Tên danh sách'), assignToUsername: str('Thành viên nhóm sẽ đi chợ'), date, note: str('Ghi chú', { maxLength: 500 }) }, ['name']),
    dynamicSchema: withMemberEnum('assignToUsername'),
    run: (a, x) => shopping.createList(a, x),
    summary: (x) => `Tạo danh sách "${x.name}"${x.assignToUsername ? ` giao cho ${x.assignToUsername}` : ''}${x.date ? `, ngày ${x.date}` : ''}`,
  },
  {
    name: 'update_shopping_list', riskLevel: 'write', requires: ['group_leader'], description: 'Sửa tên, người được giao (chọn một thành viên trong nhóm, "" để bỏ giao), ngày hoặc ghi chú của danh sách đi chợ.',
    inputSchema: S({ listId: REF, newName: str('Tên mới'), newAssignToUsername: str('Thành viên nhóm được giao mới ("" để bỏ giao)'), newDate: date, newNote: str('Ghi chú mới') }, ['listId']),
    dynamicSchema: withMemberEnum('newAssignToUsername', { allowEmpty: true }),
    run: (a, x) => shopping.updateList(a, x), summary: (x) => `Cập nhật danh sách đi chợ #${x.listId}`,
  },
  {
    name: 'add_shopping_tasks', riskLevel: 'write', requires: ['group_leader'], description: 'Thêm thực phẩm cần mua vào một danh sách đi chợ.',
    inputSchema: S({
      listId: REF,
      tasks: { type: 'array', minItems: 1, maxItems: 30, items: S({ foodName: nonEmpty('Tên thực phẩm đã khai báo'), quantity: qty, note: str('Ghi chú cho món này', { maxLength: 500 }) }, ['foodName', 'quantity']) },
    }, ['listId', 'tasks']),
    run: (a, x) => shopping.addTasks(a, x),
    summary: (x) => `Thêm ${x.tasks.length} nhiệm vụ: ${x.tasks.map((t) => `${t.foodName} ${t.quantity}`).join(', ')}`.slice(0, 300),
  },
  {
    name: 'update_shopping_task', riskLevel: 'write', requires: ['group_leader'], description: 'Sửa thực phẩm, số lượng hoặc ghi chú của một nhiệm vụ mua (chỉ khi chưa mua).',
    inputSchema: S({ taskId: REF, newFoodName: str('Tên thực phẩm mới'), newQuantity: qty, newNote: str('Ghi chú mới ("" để xóa)', { maxLength: 500 }) }, ['taskId']),
    run: (a, x) => shopping.updateTask(a, x), summary: (x) => `Sửa nhiệm vụ mua #${x.taskId}`,
  },
  {
    name: 'consume_fridge_item', riskLevel: 'write', description: 'Ghi nhận đã dùng (consume) hoặc bỏ đi (discard) một phần/toàn bộ số lượng của một mục tủ lạnh; hết thì mục tự bị xóa. Dùng khi người dùng nói "đã nấu/ăn/vứt bớt...". Khác update_fridge_item (chỉ sửa số liệu, không ghi lịch sử).',
    inputSchema: S({
      itemId: REF, quantity: qty, type: { type: 'string', enum: ['consume', 'discard'], description: 'consume = đã dùng (mặc định), discard = bỏ/hỏng' },
      note: str('Ghi chú', { maxLength: 500 }),
    }, ['itemId', 'quantity']),
    run: (a, x) => pantry.consume(a, x), summary: (x) => `${x.type === 'discard' ? 'Bỏ' : 'Dùng'} ${x.quantity} của mục tủ lạnh #${x.itemId}`,
  },
  {
    name: 'mark_shopping_purchased', riskLevel: 'write', description: 'Đánh dấu đã mua các món trong một danh sách đi chợ (trưởng nhóm hoặc người được giao). Truyền items [{taskId, purchasedQuantity?}] hoặc allPending=true để đánh dấu mọi món chưa mua; không nhập số lượng thì lấy đúng số lượng cần mua.',
    inputSchema: S({
      listId: REF, allPending: { type: 'boolean', description: 'Đánh dấu tất cả món chưa mua' },
      items: { type: 'array', minItems: 1, maxItems: 50, items: S({ taskId: REF, purchasedQuantity: { ...qty, description: 'Số lượng thực mua (mặc định bằng số lượng cần mua)' } }, ['taskId']) },
    }, ['listId']),
    run: async (a, x) => {
      let items = x.items;
      if (!items?.length) {
        if (!x.allPending) fail(400, '00296', 'Cần truyền items hoặc allPending=true');
        items = (await query(`SELECT id FROM shopping_tasks WHERE list_id = $1 AND status = 'pending'`, [intId(x.listId)])).map((t) => ({ taskId: t.id }));
        if (!items.length) fail(400, '00296', 'Danh sách không còn món nào chưa mua');
      }
      return shopping.purchase(a, { listId: x.listId, items });
    },
    summary: (x) => (x.items?.length ? `Đánh dấu đã mua ${x.items.length} món trong danh sách #${x.listId}` : `Đánh dấu đã mua mọi món chưa mua trong danh sách #${x.listId}`),
  },
  {
    name: 'store_purchased_items', riskLevel: 'write', description: 'Cất các món ĐÃ MUA của một danh sách đi chợ vào tủ lạnh. Truyền items [{taskId, useWithin?, location?, note?}] hoặc allBought=true kèm useWithin/location chung để cất mọi món đã mua chưa cất. useWithin mặc định 3 ngày sau.',
    inputSchema: S({
      listId: REF, allBought: { type: 'boolean', description: 'Cất tất cả món đã mua nhưng chưa cất' },
      useWithin: { ...dateTime, description: 'Hạn dùng chung (khi allBought) hoặc mặc định cho các món không ghi riêng' },
      location: { type: 'string', enum: ['cool', 'freezer', 'other'], description: 'Vị trí chung (mặc định cool)' },
      items: { type: 'array', minItems: 1, maxItems: 50, items: S({ taskId: REF, useWithin: dateTime, location: { type: 'string', enum: ['cool', 'freezer', 'other'] }, note: str('Ghi chú', { maxLength: 500 }) }, ['taskId']) },
    }, ['listId']),
    run: async (a, x) => {
      let items = x.items;
      if (!items?.length) {
        if (!x.allBought) fail(400, '00296', 'Cần truyền items hoặc allBought=true');
        items = (await query(`SELECT id FROM shopping_tasks WHERE list_id = $1 AND status = 'bought'`, [intId(x.listId)])).map((t) => ({ taskId: t.id }));
        if (!items.length) fail(400, '00508', 'Không có món đã mua nào chờ cất vào tủ lạnh');
      }
      return pantry.addFromPurchase(a, {
        listId: x.listId,
        items: items.map((i) => ({ itemId: i.taskId, useWithin: i.useWithin ?? x.useWithin, location: i.location ?? x.location, note: i.note })),
      });
    },
    summary: (x) => (x.items?.length ? `Cất ${x.items.length} món đã mua vào tủ lạnh` : `Cất mọi món đã mua của danh sách #${x.listId} vào tủ lạnh`),
  },
  {
    name: 'add_missing_to_shopping', riskLevel: 'write', requires: ['group_leader'], description: 'Thêm các nguyên liệu CÒN THIẾU (so với tủ lạnh) của một kế hoạch bữa ăn (planId) hoặc của mọi bữa trong một ngày (date) vào danh sách đi chợ: listId có sẵn, hoặc tạo danh sách mới (newListName).',
    inputSchema: S({ planId: REF, date, listId: REF, newListName: str('Tên danh sách mới (khi không có listId)', { maxLength: 150 }) }),
    run: (a, x) => meal.missingToShopping(a, x), summary: (x) => `Thêm nguyên liệu còn thiếu ${x.planId ? `của kế hoạch #${x.planId}` : `ngày ${x.date}`} vào danh sách đi chợ`,
  },
  {
    name: 'create_meal_plan', riskLevel: 'write', requires: ['group_leader'], description: 'Thêm một món vào kế hoạch bữa ăn: theo công thức (recipeId) hoặc theo tên thực phẩm.',
    inputSchema: S({ foodName: str('Tên thực phẩm (khi không dùng công thức)'), recipeId: REF, timestamp: dateTime, name: PERIOD }, ['timestamp', 'name']),
    run: (a, x) => meal.createMeal(a, x), summary: (x) => `Lên kế hoạch bữa ${x.name} ngày ${String(x.timestamp).slice(0, 10)}: ${x.foodName ?? `công thức #${x.recipeId}`}`,
  },
  {
    name: 'update_meal_plan', riskLevel: 'write', requires: ['group_leader'], description: 'Sửa món (thực phẩm hoặc công thức), thời điểm hoặc bữa của một kế hoạch bữa ăn.',
    inputSchema: S({ planId: REF, newFoodName: str('Tên thực phẩm mới (bỏ liên kết công thức)'), newRecipeId: REF, newTimestamp: dateTime, newName: PERIOD }, ['planId']),
    run: (a, x) => meal.updateMeal(a, x), summary: (x) => `Sửa kế hoạch bữa ăn #${x.planId}`,
  },
  {
    name: 'create_recipe', riskLevel: 'write', description: 'Viết công thức nấu ăn mới cho một thực phẩm chính, kèm nguyên liệu.',
    inputSchema: S({
      foodName: nonEmpty('Thực phẩm chính'), name: nonEmpty('Tên món'), description: str('Mô tả ngắn'), htmlContent: str('Các bước nấu dạng HTML đơn giản (<p>, <ol>, <li>)'),
      ingredients: INGREDIENTS,
    }, ['foodName', 'name', 'description', 'htmlContent']),
    run: (a, x) => meal.createRecipe(a, x), summary: (x) => `Tạo công thức "${x.name}"`,
  },
  {
    name: 'update_recipe', riskLevel: 'write', description: 'Sửa công thức nấu ăn: tên, mô tả, các bước, thực phẩm chính hoặc danh sách nguyên liệu (newIngredients thay THẾ toàn bộ danh sách cũ, nên gửi đủ cả những nguyên liệu giữ lại).',
    inputSchema: S({ recipeId: REF, newName: str('Tên mới'), newDescription: str('Mô tả mới'), newHtmlContent: str('Nội dung HTML mới'), newFoodName: str('Thực phẩm chính mới'), newIngredients: INGREDIENTS }, ['recipeId']),
    run: (a, x) => meal.updateRecipe(a, x), summary: (x) => `Sửa công thức #${x.recipeId}`,
  },
  {
    name: 'add_group_member', riskLevel: 'write', requires: ['group_admin'], description: 'Mời một người (theo username) vào nhóm gia đình; người đó phải chấp nhận lời mời thì mới trở thành thành viên.',
    inputSchema: S({ username: nonEmpty('Username') }, ['username']), run: (a, x) => account.addMember(a, x), summary: (x) => `Mời ${x.username} vào nhóm`,
  },

  // ============================== destructive ==============================
  {
    name: 'delete_food', riskLevel: 'destructive', description: 'Xóa một thực phẩm đã khai báo.',
    inputSchema: S({ name: nonEmpty('Tên thực phẩm') }, ['name']), run: (a, x) => catalog.deleteFood(a, x), summary: (x) => `Xóa thực phẩm "${x.name}"`,
  },
  {
    name: 'delete_fridge_item', riskLevel: 'destructive', description: 'Xóa khỏi tủ lạnh: theo itemId (một mục) hoặc foodName (mọi mục của thực phẩm đó).',
    inputSchema: S({ itemId: REF, foodName: str('Tên thực phẩm') }), run: (a, x) => pantry.deleteFridgeItem(a, x),
    summary: (x) => (x.itemId ? `Xóa mục tủ lạnh #${x.itemId}` : `Xóa ${x.foodName} khỏi tủ lạnh`),
  },
  {
    name: 'delete_shopping_list', riskLevel: 'destructive', requires: ['group_leader'], description: 'Xóa một danh sách đi chợ.',
    inputSchema: S({ listId: REF }, ['listId']), run: (a, x) => shopping.deleteList(a, x), summary: (x) => `Xóa danh sách đi chợ #${x.listId}`,
  },
  {
    name: 'delete_shopping_task', riskLevel: 'destructive', requires: ['group_leader'], description: 'Xóa một nhiệm vụ mua.',
    inputSchema: S({ taskId: REF }, ['taskId']), run: (a, x) => shopping.deleteTask(a, x), summary: (x) => `Xóa nhiệm vụ mua #${x.taskId}`,
  },
  {
    name: 'delete_meal_plan', riskLevel: 'destructive', requires: ['group_leader'], description: 'Xóa một kế hoạch bữa ăn.',
    inputSchema: S({ planId: REF }, ['planId']), run: (a, x) => meal.deleteMeal(a, x), summary: (x) => `Xóa kế hoạch bữa ăn #${x.planId}`,
  },
  {
    name: 'delete_recipe', riskLevel: 'destructive', description: 'Xóa một công thức nấu ăn.',
    inputSchema: S({ recipeId: REF }, ['recipeId']), run: (a, x) => meal.deleteRecipe(a, x), summary: (x) => `Xóa công thức #${x.recipeId}`,
  },
  {
    name: 'remove_group_member', riskLevel: 'destructive', requires: ['group_admin'], description: 'Xóa một thành viên (theo username) khỏi nhóm.',
    inputSchema: S({ username: nonEmpty('Username') }, ['username']), run: (a, x) => account.removeMember(a, x), summary: (x) => `Xóa ${x.username} khỏi nhóm`,
  },
];

/** read_attachment: trả ảnh dạng base64 để đưa vào tool_result. */
async function readAttachment(actor, x) {
  const att = await one('SELECT * FROM ai_attachments WHERE id = $1 AND user_id = $2', [x.attachmentId, actor.id]);
  if (!att) {
    const { ApiError } = await import('../lib/core.js');
    throw new ApiError(404, '00417', 'Không tìm thấy tệp đính kèm');
  }
  const data = fs.readFileSync(path.join(config.uploadDir, path.basename(att.file_url))).toString('base64');
  return { code: '00416', message: 'Thành công', data: { attachmentId: att.id }, image: { media_type: att.mime_type, data } };
}

export const registry = new Map(TOOLS.map((t) => [t.name, t]));

/** Điều kiện quyền của công cụ đối với vai trò hiện tại. */
export function allowed(tool, actor) {
  for (const r of tool.requires || []) {
    if (r === 'group_member' && !actor.group_id) return false;
    if (r === 'group_leader' && !isLeader(actor)) return false;
    if (r === 'group_admin' && actor.group_role !== 'admin') return false;
  }
  return true;
}

/** Danh sách công cụ gửi cho LLM, đã lọc theo vai trò, thứ tự cố định (giữ prompt cache). */
export async function toolsFor(actor) {
  const list = TOOLS.filter((t) => allowed(t, actor));
  return Promise.all(list.map(async (t) => ({ name: t.name, description: `[${t.riskLevel}] ${t.description}`, input_schema: await schemaFor(t, actor) })));
}

/** Schema gửi cho LLM: động theo người gọi nếu công cụ khai báo dynamicSchema; kiểm tra tham số (Guard) vẫn dùng schema tĩnh. */
const schemaFor = (tool, actor) => (tool.dynamicSchema ? tool.dynamicSchema(actor, tool.inputSchema) : tool.inputSchema);

export const toolCatalog = (actor) =>
  Promise.all(TOOLS.filter((t) => allowed(t, actor)).map(async (t) => ({ name: t.name, description: t.description, riskLevel: t.riskLevel, requires: t.requires ?? [], inputSchema: await schemaFor(t, actor) })));

export const todayFor = (actor) => ymdInTz(new Date(), actor.timezone);
