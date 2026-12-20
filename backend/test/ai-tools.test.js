// Kiểm thử trực tiếp Tool Registry (không qua LLM): trường sửa bổ sung và các công cụ đi chợ -> tủ lạnh.
// Chạy trong cùng tiến trình với CSDL tạm (PGlite), gọi công cụ đúng như Guard: kiểm tra schema rồi run().
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-aitools-'));
Object.assign(process.env, { DATA_DIR, DATABASE_URL: '', AI_PROVIDER: 'offline', BCRYPT_ROUNDS: '4' });

let registry, validateArgs, loadActor, one, query, leader;
before(async () => {
  const db = await import('../src/db/index.js');
  await db.openDb();
  await (await import('../src/db/seed.js')).seedIfEmpty();
  await (await import('../src/db/default-foods.js')).seedDefaultFoods();
  ({ one, query } = db);
  ({ registry } = await import('../src/ai/tools.js'));
  ({ validateArgs } = await import('../src/ai/guard.js'));
  ({ loadActor } = await import('../src/lib/core.js'));
  leader = await loadActor((await one(`SELECT id FROM users WHERE email = 'leader@gmail.com'`)).id);
});
after(async () => {
  await (await import('../src/db/index.js')).closeDb?.();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

/** Gọi công cụ như Guard: schema -> run. Trả về data của kết quả. */
async function call(name, input) {
  const tool = registry.get(name);
  const v = validateArgs(tool, input);
  assert.ok(v.ok, `${name}: schema từ chối ${v.error}`);
  return (await tool.run(leader, v.args)).data;
}

test('schema nhận các trường sửa mới', () => {
  const ok = (name, input) => assert.ok(validateArgs(registry.get(name), input).ok, `${name} ${JSON.stringify(input)}`);
  ok('update_recipe', { recipeId: 1, newIngredients: [{ foodName: 'Trứng gà', quantity: 2 }, { foodName: 'Hành lá' }] });
  ok('update_meal_plan', { planId: 1, newRecipeId: 2 });
  ok('update_shopping_task', { taskId: 1, newNote: 'mua loại hữu cơ' });
  ok('add_shopping_tasks', { listId: 1, tasks: [{ foodName: 'Trứng gà', quantity: 1, note: 'loại to' }] });
  assert.ok(!validateArgs(registry.get('consume_fridge_item'), { itemId: 1, quantity: 0 }).ok);
  assert.ok(!validateArgs(registry.get('store_purchased_items'), { listId: 1, location: 'tủ' }).ok);
});

test('luồng AI: tạo danh sách -> thêm món có ghi chú -> sửa ghi chú -> mua hết -> cất vào tủ lạnh -> dùng một phần', async () => {
  const foods = await query(`SELECT name FROM foods ORDER BY id LIMIT 2`);
  const [f1, f2] = foods.map((f) => f.name);
  const { list } = await call('create_shopping_list', { name: 'AI test' });
  const added = await call('add_shopping_tasks', { listId: list.id, tasks: [{ foodName: f1, quantity: 2, note: 'loại to' }, { foodName: f2, quantity: 1 }] });
  const taskId = added.list.items.find((i) => i.food.name === f1).id;
  assert.equal(added.list.items.find((i) => i.id === taskId).note, 'loại to');
  const upd = await call('update_shopping_task', { taskId, newNote: 'loại nhỏ' });
  assert.equal(upd.list.items.find((i) => i.id === taskId).note, 'loại nhỏ');

  // chưa mua thì không cất được
  await assert.rejects(() => call('store_purchased_items', { listId: list.id, allBought: true }), /chờ cất|chưa được mua/);
  // mua một món với số lượng thực, rồi mua nốt phần còn lại
  const bought = await call('mark_shopping_purchased', { listId: list.id, items: [{ taskId, purchasedQuantity: 3 }] });
  assert.equal(bought.list.items.find((i) => i.id === taskId).status, 'bought');
  await call('mark_shopping_purchased', { listId: list.id, allPending: true });
  await assert.rejects(() => call('mark_shopping_purchased', { listId: list.id, allPending: true }), /chưa mua/);

  const stored = await call('store_purchased_items', { listId: list.id, allBought: true, useWithin: '2030-01-10', location: 'freezer' });
  assert.ok(stored.list.items.every((i) => i.status === 'in_fridge'));
  const fridge = (await query(`SELECT * FROM fridge_items WHERE food_id = (SELECT food_id FROM shopping_tasks WHERE id = $1) ORDER BY id DESC LIMIT 1`, [taskId]))[0];
  assert.equal(fridge.quantity, 3); // đúng số lượng thực mua
  assert.equal(fridge.location, 'freezer');

  // dùng một phần rồi bỏ nốt
  const used = await call('consume_fridge_item', { itemId: fridge.id, quantity: 1, note: 'nấu canh' });
  assert.equal(used.item.quantity, 2);
  const gone = await call('consume_fridge_item', { itemId: fridge.id, quantity: 2, type: 'discard' });
  assert.equal(gone.item, null);
});

test('sửa công thức: thay danh sách nguyên liệu; kế hoạch bữa ăn đổi sang công thức khác; nguyên liệu thiếu -> danh sách', async () => {
  const [a, b] = await query(`SELECT name FROM foods ORDER BY id LIMIT 2`);
  const r1 = (await call('create_recipe', { foodName: a.name, name: 'Món 1', description: 'd', htmlContent: '<p>x</p>', ingredients: [{ foodName: a.name, quantity: 1 }] })).recipe;
  const r2 = (await call('create_recipe', { foodName: a.name, name: 'Món 2', description: 'd', htmlContent: '<p>y</p>' })).recipe;
  const edited = (await call('update_recipe', { recipeId: r1.id, newIngredients: [{ foodName: a.name, quantity: 2 }, { foodName: b.name, quantity: 5 }] })).recipe;
  assert.deepEqual(edited.ingredients.map((i) => i.food.name).sort(), [a.name, b.name].sort());

  const plan = (await call('create_meal_plan', { recipeId: r1.id, timestamp: '2031-03-01', name: 'tối' })).plan;
  const moved = (await call('update_meal_plan', { planId: plan.id, newRecipeId: r2.id })).plan;
  assert.equal(moved.recipe.id, r2.id);

  const back = (await call('update_meal_plan', { planId: plan.id, newRecipeId: r1.id })).plan;
  const miss = await call('add_missing_to_shopping', { planId: back.id, newListName: 'Thiếu cho bữa tối' });
  assert.ok(miss.list.items.length >= 1);
  assert.equal(miss.list.name, 'Thiếu cho bữa tối');
});
