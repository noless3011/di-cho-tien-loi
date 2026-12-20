// Kiểm thử đầu-cuối: khởi động server với CSDL tạm, gọi API như ứng dụng Flutter.
// Chạy: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-test-'));
let proc, logs = '';

before(async () => {
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'offline', LOG_OTP: 'true', BCRYPT_ROUNDS: '4', DATABASE_URL: '' },
  });
  proc.stdout.on('data', (d) => (logs += d));
  proc.stderr.on('data', (d) => (logs += d));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* chưa sẵn sàng */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server không khởi động được:\n${logs}`);
});
after(() => {
  proc?.kill();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

async function api(method, p, { token, body, form, headers } = {}) {
  const h = { ...(token && { Authorization: `Bearer ${token}` }), ...headers };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + p, { method, headers: h, body: payload });
  const json = await res.json();
  return { status: res.status, ...json };
}
const login = async (email) => (await api('POST', '/user/login', { body: { email, password: '123456' } })).data;
const otpFor = (email) => [...logs.matchAll(new RegExp(`cho ${email.replace('.', '\\.')}: (\\d{6})`, 'g'))].pop()?.[1];

test('đăng ký, xác minh OTP, đăng nhập, làm mới token (rotation)', async () => {
  const email = 'newuser@example.com';
  const reg = await api('POST', '/user', { body: { email, password: 'secret1', name: 'Người Mới', username: 'newuser' } });
  assert.equal(reg.code, '00035');
  assert.equal((await api('POST', '/user/login', { body: { email, password: 'secret1' } })).code, '00044');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await api('POST', '/user/verify-email', { body: { code: '000000', token: reg.data.confirmToken } })).code, '00054');
  const v = await api('POST', '/user/verify-email', { body: { code: otpFor(email), token: reg.data.confirmToken } });
  assert.equal(v.code, '00058', JSON.stringify(v));
  const l = await api('POST', '/user/login', { body: { email: 'newuser', password: 'secret1' } }); // đăng nhập bằng username
  assert.equal(l.code, '00047');
  assert.equal(l.data.user.group, null);
  const r1 = await api('POST', '/user/refresh-token', { body: { refreshToken: l.data.refreshToken } });
  assert.equal(r1.code, '00065');
  // Refresh token đã dùng -> bị từ chối và thu hồi mọi phiên
  assert.equal((await api('POST', '/user/refresh-token', { body: { refreshToken: l.data.refreshToken } })).code, '00061');
  assert.equal((await api('POST', '/user/refresh-token', { body: { refreshToken: r1.data.refreshToken } })).status, 401);
  assert.equal((await api('GET', '/user', { token: 'bad' })).code, '00012');
  assert.equal((await api('GET', '/user')).code, '00006');
});

test('quên mật khẩu bằng OTP', async () => {
  const s = await api('POST', '/user/send-password-reset-code', { body: { email: 'con@gmail.com' } });
  assert.equal(s.code, '00048');
  await new Promise((r) => setTimeout(r, 100));
  const v = await api('POST', '/user/verify-password-reset-code', { body: { code: otpFor('con@gmail.com'), token: s.data.confirmToken } });
  assert.ok(v.data.resetToken, JSON.stringify(v));
  const r = await api('POST', '/user/reset-password', { body: { email: 'con@gmail.com', token: v.data.resetToken, newPassword: '654321' } });
  assert.equal(r.code, '00068');
  assert.equal((await api('POST', '/user/login', { body: { email: 'con@gmail.com', password: '654321' } })).code, '00047');
  const c = await api('POST', '/user/login', { body: { email: 'con@gmail.com', password: '654321' } });
  assert.equal((await api('POST', '/user/change-password', { token: c.data.accessToken, body: { oldPassword: '654321', newPassword: '123456' } })).code, '00076');
});

test('nhóm: xem, thêm/xóa thành viên, quyền trưởng nhóm', async () => {
  const leader = await login('leader@gmail.com');
  const member = await login('member@gmail.com');
  const g = await api('GET', '/user/group', { token: leader.accessToken });
  assert.equal(g.data.group.members.length, 3);
  assert.equal((await api('POST', '/user/group/add', { token: member.accessToken, body: { username: 'newuser' } })).code, '00017');
  assert.equal((await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'khongco' } })).code, '00099x');
  assert.equal((await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'member' } })).code, '00099');
  assert.equal((await api('POST', '/user/group', { token: leader.accessToken })).code, '00093');
});

test('lời mời vào nhóm: phải chấp nhận mới vào; từ chối; thu hồi; không mời trùng', async () => {
  const leader = await login('leader@gmail.com');
  const t1 = (await api('POST', '/user/login', { body: { email: 'newuser@example.com', password: 'secret1' } })).data; // đã đăng ký + xác minh ở test đầu
  const t2 = await login('admin@gmail.com');
  const before = (await api('GET', '/user/group', { token: leader.accessToken })).data.group.members.length;

  // Mời test1: chưa phải thành viên, nhận thông báo kèm inviteId
  const inv = await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'newuser' } });
  assert.equal(inv.code, '00102');
  assert.equal(inv.data.group.members.length, before);
  assert.equal(inv.data.group.pendingInvites.length, 1);
  assert.equal((await api('GET', '/user', { token: t1.accessToken })).data.user.group, null);
  assert.equal((await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'newuser' } })).code, '00442'); // mời trùng
  const notes = (await api('GET', '/notification', { token: t1.accessToken })).data.notifications;
  const n = notes.find((x) => x.type === 'group_invite');
  assert.ok(n?.data.inviteId, JSON.stringify(notes));
  const mine = (await api('GET', '/user/group/invite', { token: t1.accessToken })).data.invites;
  assert.equal(mine.length, 1);

  // Người khác không chấp nhận hộ được
  assert.equal((await api('POST', '/user/group/invite/accept', { token: t2.accessToken, body: { inviteId: n.data.inviteId } })).code, '00445');
  // Chấp nhận: trở thành thành viên, hồ sơ có nhóm, trưởng nhóm nhận thông báo
  assert.equal((await api('POST', '/user/group/invite/accept', { token: t1.accessToken, body: { inviteId: n.data.inviteId } })).code, '00443');
  assert.equal((await api('GET', '/user', { token: t1.accessToken })).data.user.group.name.length > 0, true);
  assert.equal((await api('GET', '/user/group', { token: leader.accessToken })).data.group.members.length, before + 1);
  assert.equal((await api('POST', '/user/group/invite/accept', { token: t1.accessToken, body: { inviteId: n.data.inviteId } })).code, '00445'); // dùng lại

  // Từ chối: không vào nhóm
  await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'admin' } });
  const id2 = (await api('GET', '/user/group/invite', { token: t2.accessToken })).data.invites[0].id;
  assert.equal((await api('POST', '/user/group/invite/decline', { token: t2.accessToken, body: { inviteId: id2 } })).code, '00444');
  assert.equal((await api('GET', '/user', { token: t2.accessToken })).data.user.group, null);

  // Thu hồi lời mời chưa chấp nhận
  await api('POST', '/user/group/add', { token: leader.accessToken, body: { username: 'admin' } });
  const id3 = (await api('GET', '/user/group/invite', { token: t2.accessToken })).data.invites[0].id;
  assert.equal((await api('DELETE', '/user/group/invite', { token: leader.accessToken, body: { inviteId: id3 } })).code, '00447');
  assert.equal((await api('POST', '/user/group/invite/accept', { token: t2.accessToken, body: { inviteId: id3 } })).code, '00445');

  // Dọn: test1 rời nhóm để không ảnh hưởng các test khác
  await api('POST', '/user/group/leave', { token: t1.accessToken });
});

test('giao việc đi chợ: nhận username, @username hoặc tên hiển thị; lỗi gợi ý username hợp lệ; đổi/bỏ giao', async () => {
  const leader = await login('leader@gmail.com');
  const member = await login('member@gmail.com');
  const mk = (body) => api('POST', '/shopping', { token: leader.accessToken, body: { name: 'Giao việc', ...body } });
  const byName = await mk({ assignToUsername: 'Nguyễn Thị Mẹ' }); // tên hiển thị
  assert.equal(byName.status, 201);
  assert.equal(byName.data.list.assignedTo.username, 'member');
  assert.equal((await mk({ assignToUsername: '@MEMBER' })).data.list.assignedTo.username, 'member'); // @ và hoa/thường
  const bad = await mk({ assignToUsername: 'khongco' });
  assert.equal(bad.code, '00245');
  assert.match(bad.message, /Username thành viên trong nhóm: .*member/);
  // đổi người rồi bỏ giao (cùng đường chạy với công cụ AI update_shopping_list)
  const id = byName.data.list.id;
  const toCon = await api('PUT', '/shopping', { token: leader.accessToken, body: { listId: id, newAssignToUsername: 'con' } });
  assert.equal(toCon.data.list.assignedTo.username, 'con');
  const none = await api('PUT', '/shopping', { token: leader.accessToken, body: { listId: id, newAssignToUsername: '' } });
  assert.equal(none.data.list.assignedTo, null);
  assert.equal((await api('PUT', '/shopping', { token: member.accessToken, body: { listId: id, newAssignToUsername: 'con' } })).status, 403);
});

test('thực phẩm, danh mục, đơn vị (form urlencoded như đặc tả)', async () => {
  const { accessToken: t } = await login('leader@gmail.com');
  const form = new URLSearchParams({ name: 'Đậu phụ', foodCategoryName: 'Rau củ', unitName: 'cái' });
  const c = await api('POST', '/food', { token: t, form });
  assert.equal(c.code, '00160', JSON.stringify(c));
  assert.equal((await api('POST', '/food', { token: t, form })).code, '00151');
  assert.equal((await api('POST', '/food', { token: t, body: { name: 'X', foodCategoryName: 'Không có', unitName: 'kg' } })).code, '00155');
  const list = await api('GET', '/food?q=đậu', { token: t });
  assert.equal(list.data.foods[0].name, 'Đậu phụ');
  const u = await api('PUT', '/food', { token: t, body: { name: 'Đậu phụ', newName: 'Đậu hũ', newUnit: 'hộp' } });
  assert.equal(u.data.food.unit.name, 'hộp');
  assert.equal((await api('DELETE', '/food', { token: t, body: { name: 'Đậu hũ' } })).code, '00184');
  assert.equal((await api('GET', '/admin/category', { token: t })).code, '00019');
  const admin = await login('admin@gmail.com');
  assert.equal((await api('POST', '/admin/unit', { token: admin.accessToken, body: { unitName: 'lon' } })).code, '00116');
  assert.equal((await api('PUT', '/admin/unit', { token: admin.accessToken, body: { oldName: 'lon', newName: 'lon nhỏ' } })).code, '00122');
  assert.equal((await api('DELETE', '/admin/unit', { token: admin.accessToken, body: { unitName: 'kg' } })).code, '00506');
  assert.equal((await api('DELETE', '/admin/unit', { token: admin.accessToken, body: { unitName: 'lon nhỏ' } })).code, '00128');
  const logs = await api('GET', '/admin/logs', { token: admin.accessToken });
  assert.ok(logs.data.logs.some((l) => l.action === 'admin.unit.create'));
});

test('tủ lạnh: thêm, sửa (khóa lạc quan), dùng, xóa, tra theo tên', async () => {
  const { accessToken: t } = await login('member@gmail.com');
  const f = await api('GET', '/fridge', { token: t });
  assert.equal(f.code, '00228');
  assert.ok(f.data.summary.total >= 10);
  assert.ok(f.data.items.some((i) => i.status === 'expired'));
  const c = await api('POST', '/fridge', { token: t, body: { foodName: 'Chuối', quantity: 1.5, useWithin: '2030-01-01', location: 'cool' } });
  assert.equal(c.code, '00202');
  const item = c.data.item;
  assert.equal((await api('PUT', '/fridge', { token: t, body: { itemId: item.id, version: 99, newQuantity: 2 } })).code, '00523');
  const u = await api('PUT', '/fridge', { token: t, body: { itemId: item.id, version: item.version, newQuantity: 2, newNote: 'chín' } });
  assert.equal(u.data.item.quantity, 2);
  const cs = await api('POST', '/fridge/consume', { token: t, body: { itemId: item.id, version: u.data.item.version, quantity: 0.5, type: 'consume' } });
  assert.equal(cs.data.item.quantity, 1.5);
  assert.equal((await api('GET', `/fridge/${encodeURIComponent('Chuối')}`, { token: t })).code, '00237');
  assert.equal((await api('GET', `/fridge/item/${item.id}`, { token: t })).data.item.food.name, 'Chuối');
  assert.equal((await api('DELETE', '/fridge', { token: t, body: { itemId: item.id } })).code, '00224');
  assert.equal((await api('POST', '/fridge', { token: t, body: { foodName: 'Không tồn tại', quantity: 1, useWithin: '2030-01-01' } })).code, '00194');
});

test('đi chợ: tạo danh sách, nhiệm vụ, mua (idempotent), cất tủ lạnh', async () => {
  const leader = await login('leader@gmail.com');
  const member = await login('member@gmail.com');
  assert.equal((await api('POST', '/shopping', { token: member.accessToken, body: { name: 'X' } })).code, '00243');
  const c = await api('POST', '/shopping', { token: leader.accessToken, body: { name: 'Chợ sáng', assignToUsername: 'member', note: 'nhanh' } });
  assert.equal(c.code, '00249');
  const listId = c.data.list.id;
  const add = await api('POST', '/shopping/task', { token: leader.accessToken, body: { listId, tasks: [{ foodName: 'Táo', quantity: '1' }, { foodName: 'Không có', quantity: 1 }] } });
  assert.equal(add.code, '00287');
  assert.equal(add.data.failed.length, 1);
  assert.equal((await api('POST', '/shopping/item', { token: leader.accessToken, body: { listId, items: [{ foodName: 'Táo', quantity: 1 }] } })).code, '00285x');
  const taskId = add.data.created[0].id;
  assert.equal((await api('PUT', '/shopping/task', { token: leader.accessToken, body: { taskId, newQuantity: 2 } })).code, '00312');
  const notis = await api('GET', '/notification', { token: member.accessToken });
  assert.ok(notis.data.notifications.some((n) => n.type === 'shopping'));
  const key = `k-${Date.now()}`;
  const p1 = await api('POST', '/shopping/purchase', { token: member.accessToken, body: { listId, items: [{ itemId: taskId, purchasedQuantity: 2 }] }, headers: { 'Idempotency-Key': key } });
  assert.equal(p1.data.list.progress.done, true);
  const p2 = await api('POST', '/shopping/purchase', { token: member.accessToken, body: { listId, items: [{ itemId: taskId }] }, headers: { 'Idempotency-Key': key } });
  assert.deepEqual(p2.data, p1.data);
  const fr = await api('POST', '/fridge/from-purchase', { token: member.accessToken, body: { listId, items: [{ itemId: taskId, useWithin: '2030-02-01', location: 'cool' }] }, headers: { 'Idempotency-Key': `${key}-f` } });
  assert.equal(fr.data.list.items[0].status, 'in_fridge');
  const lists = await api('GET', '/shopping/item?status=open', { token: leader.accessToken });
  assert.ok(!lists.data.lists.some((l) => l.id === listId));
  assert.equal((await api('GET', `/shopping/${listId}`, { token: leader.accessToken })).data.list.assignedTo.username, 'member');
  assert.equal((await api('DELETE', '/shopping', { token: leader.accessToken, body: { listId } })).code, '00275');
  const stats = await api('GET', '/stats', { token: leader.accessToken });
  assert.ok(stats.data.totals.purchase >= 3);
});

test('bữa ăn, công thức, nguyên liệu thiếu -> danh sách đi chợ', async () => {
  const { accessToken: t } = await login('leader@gmail.com');
  const today = new Date().toISOString().slice(0, 10);
  const recipes = await api('GET', '/recipe', { token: t });
  assert.equal(recipes.code, '00378');
  const r = await api('POST', '/recipe', {
    token: t,
    body: { foodName: 'Thịt lợn', name: 'Thịt kho', description: 'Ngon', htmlContent: '<p>Kho</p><script>alert(1)</script>', ingredients: [{ foodName: 'Thịt lợn', quantity: 0.5 }, { foodName: 'Nước mắm', quantity: null }] },
  });
  assert.equal(r.code, '00357');
  assert.ok(!r.data.recipe.htmlContent.includes('script'));
  const m = await api('POST', '/meal', { token: t, body: { recipeId: r.data.recipe.id, timestamp: today, period: 'trưa' } });
  assert.equal(m.code, '00322');
  const m2 = await api('POST', '/meal', { token: t, body: { foodName: 'Táo', timestamp: `${today}T19:00:00+07:00`, name: 'tối' } });
  assert.equal(m2.code, '00322');
  const ing = await api('GET', `/meal/ingredients?planId=${m.data.plan.id}`, { token: t });
  assert.ok(ing.data.ingredients.some((i) => i.food.name === 'Thịt lợn' && !i.enough));
  const miss = await api('POST', '/meal/missing-to-shopping', { token: t, body: { planId: m.data.plan.id, newListName: 'Thiếu cho thịt kho' } });
  assert.ok(miss.data.list.items.some((i) => i.food.name === 'Thịt lợn'));
  const day = await api('GET', `/meal?date=${today}`, { token: t });
  assert.ok(day.data.mealPlans.length >= 3);
  assert.equal((await api('PUT', '/meal', { token: t, body: { planId: m2.data.plan.id, newName: 'sáng' } })).data.plan.mealPeriod, 'sáng');
  assert.equal((await api('DELETE', '/meal', { token: t, body: { mealPlanId: m2.data.plan.id } })).code, '00330');
  const sug = await api('GET', '/recipe/suggest', { token: t });
  assert.ok(sug.data.suggestions.length >= 5);
  assert.equal((await api('PUT', '/recipe', { token: t, body: { recipeId: r.data.recipe.id, newName: 'Thịt kho tàu' } })).data.recipe.name, 'Thịt kho tàu');
  assert.equal((await api('DELETE', '/recipe', { token: t, body: { recipeId: r.data.recipe.id } })).code, '00376');
});

test('AI (ngoại tuyến): đọc tự chạy, ghi chờ xác nhận, xác nhận theo phụ thuộc, nhật ký nguồn ai', async () => {
  const leader = await login('leader@gmail.com');
  const t = leader.accessToken;
  const s = await api('GET', '/ai/settings', { token: t });
  assert.equal(s.data.settings.autoExecuteLevel, 'read');
  const c1 = await api('POST', '/ai/chat', { token: t, body: { message: 'Tủ lạnh còn gì sắp hết hạn?', stream: false } });
  assert.equal(c1.code, '00410');
  assert.ok(c1.data.message.content.includes('Hành lá'));
  assert.equal(c1.data.executedActions[0].tool, 'find_expiring_items');
  const c2 = await api('POST', '/ai/chat', { token: t, body: { conversationId: c1.data.conversationId, message: 'Mua thêm cà chua và hành lá nhé' } });
  assert.equal(c2.data.pendingActions.length, 2);
  const [listAct, taskAct] = c2.data.pendingActions;
  assert.equal(taskAct.dependsOn, listAct.actionId);
  // Xác nhận con trước cha -> thất bại; cha + con -> thành công theo thứ tự
  const bad = await api('POST', '/ai/action/confirm', { token: t, body: { actionIds: [taskAct.actionId], editedArguments: { [taskAct.actionId]: { listId: 'x', tasks: [] } } } });
  assert.equal(bad.code, '00422');
  const okc = await api('POST', '/ai/action/confirm', { token: t, body: { actionIds: [listAct.actionId, taskAct.actionId] } });
  assert.equal(okc.code, '00423', JSON.stringify(okc));
  assert.deepEqual(okc.data.results.map((r) => r.resultCode), ['00249', '00287']);
  assert.equal((await api('POST', '/ai/action/confirm', { token: t, body: { actionIds: [listAct.actionId] } })).code, '00424');
  const detail = await api('GET', `/ai/conversation/${c1.data.conversationId}`, { token: t });
  assert.ok(detail.data.messages.some((m) => m.role === 'tool'));
  assert.ok(detail.data.messages.some((m) => m.toolCalls.includes('find_expiring_items')));
  // Từ chối cha -> con bị đánh dấu thất bại
  const c3 = await api('POST', '/ai/chat', { token: t, body: { message: 'đi chợ mua táo' } });
  const rej = await api('POST', '/ai/action/reject', { token: t, body: { actionIds: [c3.data.pendingActions[0].actionId], reason: 'không cần' } });
  assert.equal(rej.code, '00425');
  const acts = await api('GET', `/ai/action?conversationId=${c3.data.conversationId}`, { token: t });
  assert.deepEqual(acts.data.actions.map((a) => a.status).sort(), ['failed', 'rejected']);
  const admin = await login('admin@gmail.com');
  const logs = await api('GET', '/admin/logs?source=ai', { token: admin.accessToken });
  assert.ok(logs.data.logs.some((l) => l.action === 'shopping.create' && l.aiActionId === listAct.actionId));
  const aiLogs = await api('GET', '/admin/ai/logs', { token: admin.accessToken });
  assert.equal(aiLogs.code, '00436');
  // Thành viên thường không thấy công cụ của trưởng nhóm
  const member = await login('member@gmail.com');
  const tools = await api('GET', '/ai/tools', { token: member.accessToken });
  assert.ok(!tools.data.tools.some((x) => x.name === 'create_shopping_list'));
  // Tham số người được giao là enum các thành viên thật của nhóm (AI chọn, không đoán)
  const leaderTools = await api('GET', '/ai/tools', { token: t });
  const createList = leaderTools.data.tools.find((x) => x.name === 'create_shopping_list');
  assert.deepEqual([...createList.inputSchema.properties.assignToUsername.enum].sort(), ['con', 'leader', 'member']);
  assert.match(createList.inputSchema.properties.assignToUsername.description, /member = Nguyễn Thị Mẹ/);
  const updateList = leaderTools.data.tools.find((x) => x.name === 'update_shopping_list');
  assert.ok(updateList.inputSchema.properties.newAssignToUsername.enum.includes(''));
  assert.equal((await api('GET', `/ai/conversation/${c1.data.conversationId}`, { token: member.accessToken })).code, '00403');
  assert.equal((await api('PUT', '/ai/settings', { token: t, body: { autoExecuteLevel: 'all' } })).code, '00429');
  const usage = await api('GET', '/ai/usage', { token: t });
  assert.ok(usage.data.totals.requestCount >= 3);
});

test('AI: stream SSE và gợi ý chủ động', async () => {
  const { accessToken: t } = await login('leader@gmail.com');
  const res = await fetch(`${BASE}/ai/chat`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'tủ lạnh còn gì', stream: true }) });
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const text = await res.text();
  for (const ev of ['conversation', 'message.delta', 'tool.finished', 'message.completed', 'done']) assert.ok(text.includes(`event: ${ev}`), ev);
  const s = await api('POST', '/ai/suggestion/refresh', { token: t });
  assert.equal(s.code, '00431');
  const exp = s.data.suggestions.find((x) => x.type === 'expiring_food');
  assert.ok(exp, JSON.stringify(s.data));
  const acc = await api('POST', '/ai/suggestion/accept', { token: t, body: { suggestionId: exp.id } });
  assert.equal(acc.code, '00434');
  assert.equal(acc.data.pendingActions[0].tool, 'create_meal_plan');
  assert.equal((await api('POST', '/ai/suggestion/accept', { token: t, body: { suggestionId: exp.id } })).code, '00432');
  const okc = await api('POST', '/ai/action/confirm', { token: t, body: { actionIds: [acc.data.pendingActions[0].actionId] } });
  assert.equal(okc.code, '00423', JSON.stringify(okc));
});

test('xóa tài khoản: trưởng nhóm phải chuyển quyền trước', async () => {
  const leader = await login('leader@gmail.com');
  assert.equal((await api('DELETE', '/user', { token: leader.accessToken })).code, '00501');
  const t = await api('PUT', '/user/group/leader', { token: leader.accessToken, body: { username: 'member' } });
  assert.equal(t.code, '00504');
  assert.equal((await api('DELETE', '/user', { token: leader.accessToken })).code, '00092');
  const member = await login('member@gmail.com');
  assert.equal((await api('GET', '/user', { token: member.accessToken })).data.user.groupRole, 'admin');
});
