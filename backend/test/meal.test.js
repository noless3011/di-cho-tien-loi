// Kiểm thử UC07 (công thức), UC08 (kế hoạch bữa ăn), UC09 (gợi ý món) trên server thật với CSDL tạm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4200 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}/it4788`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-meal-'));
let proc, token, logs = '';

before(async () => {
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'offline', BCRYPT_ROUNDS: '4', DATABASE_URL: '' },
  });
  proc.stdout.on('data', (d) => (logs += d));
  proc.stderr.on('data', (d) => (logs += d));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* chưa sẵn sàng */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  token = (await api('POST', '/user/login', { email: 'leader@gmail.com', password: '123456' })).data?.accessToken;
  assert.ok(token, `Server không khởi động được:\n${logs}`);
});
after(() => {
  proc?.kill();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}
const newRecipe = async (extra) => {
  const r = await api('POST', '/recipe', { foodName: 'Táo', name: 'Món thử', description: 'Mô tả', htmlContent: '<p>Bước 1</p>', ...extra });
  assert.equal(r.code, '00357', JSON.stringify(r));
  return r.data.recipe;
};
const newPlan = async (body) => {
  const r = await api('POST', '/meal', { period: 'tối', ...body });
  assert.equal(r.code, '00322', JSON.stringify(r));
  return r.data.plan;
};

test('nguyên liệu chính luôn được tính khi gợi ý món và kiểm tra nguyên liệu', async () => {
  // Tủ lạnh mẫu có Gạo, không có Cá hồi.
  const r = await newRecipe({ foodName: 'Cá hồi', name: 'Cơm cá hồi', ingredients: [{ foodName: 'Gạo', quantity: 0.1 }] });
  const s = (await api('GET', '/recipe/suggest')).data.suggestions.find((x) => x.recipe.id === r.id);
  assert.equal(s.canCook, false);
  assert.deepEqual([s.availableIngredients, s.totalIngredients], [1, 2]);
  const plan = await newPlan({ recipeId: r.id, timestamp: '2030-01-05' });
  const miss = await api('POST', '/meal/missing-to-shopping', { planId: plan.id, newListName: 'Mua cá' });
  assert.deepEqual(miss.data.list.items.map((i) => i.food.name), ['Cá hồi']);
});

test('đổi nguyên liệu chính: cập nhật danh sách nguyên liệu và kế hoạch đã lên', async () => {
  const r = await newRecipe({ foodName: 'Cá hồi', ingredients: [{ foodName: 'Gạo', quantity: 0.1 }] });
  await newPlan({ recipeId: r.id, timestamp: '2030-01-06' });
  const u = (await api('PUT', '/recipe', { recipeId: r.id, newFoodName: 'Tôm' })).data.recipe;
  assert.deepEqual(u.ingredients.map((i) => i.food.name).sort(), ['Gạo', 'Tôm']);
  assert.equal((await api('GET', '/meal?date=2030-01-06')).data.mealPlans[0].food.name, 'Tôm');
});

test('gợi ý món thay đổi khi tủ lạnh thay đổi', async () => {
  const canh = async () => (await api('GET', '/recipe/suggest')).data.suggestions.find((x) => x.recipe.name === 'Canh tôm rau muống');
  assert.equal((await canh()).canCook, false);
  assert.equal((await api('POST', '/fridge', { foodName: 'Rau muống', quantity: 2, useWithin: '2035-01-01' })).code, '00202');
  assert.equal((await canh()).canCook, true);
});

test('ngày, ID và số lượng không hợp lệ trả về mã lỗi nghiệp vụ, không phải lỗi máy chủ', async () => {
  const meal = { foodName: 'Táo', period: 'tối' };
  const recipe = { foodName: 'Táo', name: 'Món', description: 'd', htmlContent: '<p>x</p>' };
  const cases = [
    ['GET', '/meal?date=abc', null, '00315'],
    ['GET', '/meal?from=2026-13-45', null, '00315'],
    ['GET', '/meal/ingredients?date=abc', null, '00315'],
    ['POST', '/meal/missing-to-shopping', { date: 'abc' }, '00315'],
    ['POST', '/meal', { ...meal, timestamp: '2026-02-31' }, '00315'],
    ['POST', '/meal', { ...meal, timestamp: '2026-13-45' }, '00315'],
    ['GET', '/recipe?foodId=abc', null, '00350'],
    ['GET', '/recipe/99999999999999999999', null, '00372'],
    ['DELETE', '/meal', { planId: '99999999999999999999' }, '00324'],
    ['POST', '/recipe', { ...recipe, ingredients: [{ foodName: 'Táo', quantity: 1e12 }] }, '00349'],
    ['POST', '/recipe', { ...recipe, ingredients: [{ foodName: 'Táo', quantity: 0.0001 }] }, '00349'],
  ];
  for (const [method, p, body, code] of cases) {
    const r = await api(method, p, body);
    assert.deepEqual([r.status, r.code], [400, code], `${method} ${p} ${JSON.stringify(body)}`);
  }
  assert.equal((await api('GET', '/meal?date=2028-02-29')).code, '00348'); // năm nhuận
});

test('tìm công thức theo tên món, mô tả và nguyên liệu chính', async () => {
  const search = async (q) => (await api('GET', `/recipe?q=${encodeURIComponent(q)}`)).data.recipes.map((r) => r.name);
  assert.deepEqual(await search('bông cải'), ['Bò xào bông cải']); // tên món
  assert.deepEqual(await search('đậm đà'), ['Gà kho gừng']); // mô tả
  assert.deepEqual(await search(' Thịt bò '), ['Bò xào bông cải']); // nguyên liệu chính
  assert.deepEqual(await search('%'), []);
  await newRecipe({ name: 'Nước ép 100% táo' });
  assert.deepEqual(await search('100%'), ['Nước ép 100% táo']);
});

test('trường bắt buộc: tạo công thức và sửa kế hoạch không nhận giá trị trống', async () => {
  const full = { foodName: 'Táo', name: 'Món', description: 'd', htmlContent: '<p>x</p>' };
  const create = async (extra) => (await api('POST', '/recipe', { ...full, ...extra })).code;
  assert.equal(await create({ description: ' ' }), '00352');
  assert.equal(await create({ htmlContent: undefined }), '00353');
  assert.equal(await create({ htmlContent: '<script>alert(1)</script>' }), '00353');
  const plan = await newPlan({ foodName: 'Táo', timestamp: '2030-02-01' });
  const edit = async (extra) => (await api('PUT', '/meal', { planId: plan.id, ...extra })).code;
  assert.equal(await edit({}), '00333');
  assert.equal(await edit({ newFoodName: '' }), '00334');
  assert.equal(await edit({ newTimestamp: '' }), '00335');
  assert.equal(await edit({ newName: '' }), '00336');
  assert.equal(await edit({ newName: 'sáng', newFoodName: null }), '00344');
});

test('làm sạch HTML: giữ định dạng, chặn script, sự kiện và liên kết javascript:/data:', async () => {
  const { htmlContent } = await newRecipe({
    htmlContent: '<h2>Sơ chế</h2><ol><li><b>Rửa</b></li></ol><img src="https://a.vn/x.jpg" onerror="alert(1)"><a href="javascript:alert(1)">a</a><a href="data:text/html,x">b</a>',
  });
  assert.ok(htmlContent.includes('<h2>Sơ chế</h2><ol><li><b>Rửa</b></li></ol>'));
  assert.ok(htmlContent.includes('https://a.vn/x.jpg'));
  assert.doesNotMatch(htmlContent, /onerror|javascript:|data:/);
});

test('xóa công thức đang có trong lịch: báo trước số bữa ăn và xóa kèm', async () => {
  const r = await newRecipe();
  await newPlan({ recipeId: r.id, timestamp: '2030-03-01' });
  await newPlan({ recipeId: r.id, timestamp: '2030-03-02' });
  assert.equal((await api('GET', `/recipe/${r.id}`)).data.recipe.mealPlanCount, 2);
  const del = await api('DELETE', '/recipe', { recipeId: r.id });
  assert.deepEqual([del.code, del.data.deletedMealPlans], ['00376', 2]);
  assert.equal((await api('GET', '/meal?from=2030-03-01&to=2030-03-02')).data.mealPlans.length, 0);
});
