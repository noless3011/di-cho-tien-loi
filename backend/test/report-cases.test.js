// Bộ ca kiểm thử theo chức năng (Chương 6 của báo cáo). Mỗi ca ghi lại đầu vào, mã mong đợi và kết quả thực tế
// vào test/results/report-cases.json để đưa vào báo cáo. Chạy: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4100 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-cases-'));
const RESULTS = path.resolve(import.meta.dirname, 'results', 'report-cases.json');
let proc, logs = '';
const results = [];

before(async () => {
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'offline', LOG_OTP: 'true', BCRYPT_ROUNDS: '4', DATABASE_URL: '' },
  });
  proc.stdout.on('data', (d) => (logs += d));
  proc.stderr.on('data', (d) => (logs += d));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* chờ */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(logs);
});
after(() => {
  proc?.kill();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
  fs.writeFileSync(RESULTS, JSON.stringify(results, null, 1));
});

async function call(method, p, { token, body, headers } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}
const login = async (email, password = '123456') => (await call('POST', '/user/login', { body: { email, password } })).data?.accessToken;
const otp = (email) => [...logs.matchAll(new RegExp(`cho ${email.replace('.', '\\.')}: (\\d{6})`, 'g'))].pop()?.[1];

/** Chạy một ca, ghi kết quả; check (tùy chọn) kiểm tra thêm dữ liệu trả về. */
async function tc(id, group, desc, input, expect, run, check) {
  const r = await run();
  let pass = r.code === expect;
  let note = '';
  if (pass && check) {
    try { note = (await check(r)) || ''; } catch (e) { pass = false; note = e.message; }
  }
  results.push({ id, group, desc, input, expect, actual: r.code, message: r.message, status: r.status, pass, note });
  assert.equal(r.code, expect, `${id}: ${r.message}`);
  assert.ok(pass, `${id}: ${note}`);
  return r;
}

test('các ca kiểm thử chức năng', async () => {
  // ---------------- UC01 Xác thực ----------------
  const G1 = 'UC01 Xác thực tài khoản';
  await tc('TC01', G1, 'Đăng ký để trống mọi trường', 'email = "", password = "", name = ""', '00025', () => call('POST', '/user', { body: {} }));
  await tc('TC02', G1, 'Đăng ký với email sai định dạng', 'email = "abc", password = "secret1", name = "Lan Anh"', '00026', () => call('POST', '/user', { body: { email: 'abc', password: 'secret1', name: 'Lan Anh' } }));
  await tc('TC03', G1, 'Mật khẩu ngắn hơn 6 ký tự (biên dưới)', 'password = "12345"', '00027', () => call('POST', '/user', { body: { email: 'a@x.vn', password: '12345', name: 'Lan Anh' } }));
  await tc('TC04', G1, 'Mật khẩu dài hơn 20 ký tự (biên trên)', 'password = 21 ký tự', '00027', () => call('POST', '/user', { body: { email: 'a@x.vn', password: 'x'.repeat(21), name: 'Lan Anh' } }));
  await tc('TC05', G1, 'Tên ngắn hơn 4 ký tự', 'name = "Lan"', '00028', () => call('POST', '/user', { body: { email: 'a@x.vn', password: 'secret1', name: 'Lan' } }));
  await tc('TC06', G1, 'Email đã tồn tại', 'email = "leader@gmail.com"', '00032', () => call('POST', '/user', { body: { email: 'leader@gmail.com', password: 'secret1', name: 'Lan Anh' } }));
  await tc('TC07', G1, 'Tên người dùng đã tồn tại', 'username = "leader"', '00084', () => call('POST', '/user', { body: { email: 'b@x.vn', password: 'secret1', name: 'Lan Anh', username: 'leader' } }));
  const reg = await tc('TC08', G1, 'Đăng ký hợp lệ', 'email = "lan@x.vn", password = "secret1", name = "Lan Anh", username = "lananh"', '00035',
    () => call('POST', '/user', { body: { email: 'lan@x.vn', password: 'secret1', name: 'Lan Anh', username: 'lananh' } }), (r) => assert.ok(r.data.confirmToken));
  await tc('TC09', G1, 'Đăng nhập khi chưa xác minh email', 'email = "lan@x.vn", password đúng', '00044', () => call('POST', '/user/login', { body: { email: 'lan@x.vn', password: 'secret1' } }));
  await tc('TC10', G1, 'Nhập sai mã OTP', 'code = "000000"', '00054', () => call('POST', '/user/verify-email', { body: { code: '000000', token: reg.data.confirmToken } }));
  await new Promise((r) => setTimeout(r, 100));
  await tc('TC11', G1, 'Nhập đúng mã OTP', 'code = mã gửi qua email', '00058', () => call('POST', '/user/verify-email', { body: { code: otp('lan@x.vn'), token: reg.data.confirmToken } }));
  await tc('TC12', G1, 'Đăng nhập để trống', 'email = "", password = ""', '00038', () => call('POST', '/user/login', { body: {} }));
  await tc('TC13', G1, 'Đăng nhập sai mật khẩu', 'password = "sai1234"', '00045', () => call('POST', '/user/login', { body: { email: 'lan@x.vn', password: 'sai1234' } }));
  const ok = await tc('TC14', G1, 'Đăng nhập bằng tên người dùng', 'email = "lananh", password = "secret1"', '00047', () => call('POST', '/user/login', { body: { email: 'lananh', password: 'secret1' } }));
  await tc('TC15', G1, 'Làm mới token hợp lệ', 'refreshToken vừa cấp', '00065', () => call('POST', '/user/refresh-token', { body: { refreshToken: ok.data.refreshToken } }));
  await tc('TC16', G1, 'Gửi lại refresh token đã dùng', 'refreshToken cũ', '00061', () => call('POST', '/user/refresh-token', { body: { refreshToken: ok.data.refreshToken } }));
  await tc('TC17', G1, 'Gọi API không có token', 'GET user/ không có Authorization', '00006', () => call('GET', '/user'));

  const leader = await login('leader@gmail.com');
  const member = await login('member@gmail.com');
  const admin = await login('admin@gmail.com');

  // ---------------- UC02 Nhóm ----------------
  const G2 = 'UC02 Quản lý nhóm gia đình';
  await tc('TC18', G2, 'Thành viên thêm người vào nhóm', 'member thêm username = "lananh"', '00017', () => call('POST', '/user/group/add', { token: member, body: { username: 'lananh' } }));
  await tc('TC19', G2, 'Thêm username không tồn tại', 'username = "khongco"', '00099x', () => call('POST', '/user/group/add', { token: leader, body: { username: 'khongco' } }));
  await tc('TC20', G2, 'Thêm người đã thuộc nhóm', 'username = "member"', '00099', () => call('POST', '/user/group/add', { token: leader, body: { username: 'member' } }));
  const LANANH = await login('lananh', 'secret1');
  await tc('TC21', G2, 'Thêm thành viên hợp lệ', 'username = "lananh"', '00102', () => call('POST', '/user/group/add', { token: leader, body: { username: 'lananh' } }),
    (r) => { assert.equal(r.data.group.members.length, 3); assert.equal(r.data.group.pendingInvites.length, 1); return 'Lời mời chờ chấp nhận, chưa là thành viên'; });
  const inviteId = (await call('GET', '/user/group/invite', { token: LANANH })).data.invites[0].id;
  await tc('TC21a', G2, 'Người được mời chấp nhận lời mời', 'lananh chấp nhận lời mời', '00443', () => call('POST', '/user/group/invite/accept', { token: LANANH, body: { inviteId } }),
    (r) => assert.equal(r.data.group.members.length, 4));
  await tc('TC22', G2, 'Trưởng nhóm tự xóa mình', 'username = "leader"', '00503', () => call('DELETE', '/user/group', { token: leader, body: { username: 'leader' } }));
  await tc('TC23', G2, 'Xóa thành viên hợp lệ', 'username = "lananh"', '00106', () => call('DELETE', '/user/group', { token: leader, body: { username: 'lananh' } }));

  // ---------------- UC05 Tủ lạnh ----------------
  const G5 = 'UC05 Quản lý tủ lạnh';
  const fr = (body) => () => call('POST', '/fridge', { token: member, body });
  await tc('TC24', G5, 'Thêm khi thiếu tên thực phẩm', 'foodName = "", quantity = 1', '00190', fr({ quantity: 1, useWithin: '2030-01-01' }));
  await tc('TC25', G5, 'Số lượng bằng 0 (biên)', 'quantity = 0', '00192', fr({ foodName: 'Táo', quantity: 0, useWithin: '2030-01-01' }));
  await tc('TC26', G5, 'Số lượng âm', 'quantity = -1', '00192', fr({ foodName: 'Táo', quantity: -1, useWithin: '2030-01-01' }));
  await tc('TC27', G5, 'Hạn dùng sai định dạng', 'useWithin = "abc"', '00191', fr({ foodName: 'Táo', quantity: 1, useWithin: 'abc' }));
  await tc('TC28', G5, 'Thực phẩm chưa khai báo', 'foodName = "Sầu riêng"', '00194', fr({ foodName: 'Sầu riêng', quantity: 1, useWithin: '2030-01-01' }));
  const item = await tc('TC29', G5, 'Thêm hợp lệ', 'foodName = "Táo", quantity = 1.5, useWithin = "2030-01-01", location = "cool"', '00202',
    fr({ foodName: 'Táo', quantity: 1.5, useWithin: '2030-01-01', location: 'cool' }), (r) => assert.equal(r.data.item.quantity, 1.5));
  const it = item.data.item;
  await tc('TC30', G5, 'Sửa với version cũ (người khác vừa sửa)', 'itemId, version = 99, newQuantity = 2', '00523',
    () => call('PUT', '/fridge', { token: member, body: { itemId: it.id, version: 99, newQuantity: 2 } }));
  const upd = await tc('TC31', G5, 'Sửa hợp lệ', 'itemId, version đúng, newQuantity = 2', '00216',
    () => call('PUT', '/fridge', { token: member, body: { itemId: it.id, version: it.version, newQuantity: 2 } }), (r) => assert.equal(r.data.item.version, it.version + 1));
  await tc('TC32', G5, 'Dùng nhiều hơn số đang có', 'quantity = 5 (còn 2)', '00206',
    () => call('POST', '/fridge/consume', { token: member, body: { itemId: it.id, version: upd.data.item.version, quantity: 5, type: 'consume' } }));
  await tc('TC33', G5, 'Dùng hết, mục bị xóa khỏi tủ', 'quantity = 2, type = "consume"', '00216',
    () => call('POST', '/fridge/consume', { token: member, body: { itemId: it.id, version: upd.data.item.version, quantity: 2, type: 'consume' } }), (r) => assert.equal(r.data.item, null));

  // ---------------- UC03, UC04 Mua sắm ----------------
  const G3 = 'UC03, UC04 Danh sách và thực hiện mua sắm';
  await tc('TC34', G3, 'Thành viên tạo danh sách', 'member, name = "Chợ sáng"', '00243', () => call('POST', '/shopping', { token: member, body: { name: 'Chợ sáng' } }));
  await tc('TC35', G3, 'Tạo danh sách không có tên', 'name = ""', '00239', () => call('POST', '/shopping', { token: leader, body: { name: '' } }));
  await tc('TC36', G3, 'Giao cho người ngoài nhóm', 'assignToUsername = "admin"', '00246', () => call('POST', '/shopping', { token: leader, body: { name: 'Chợ sáng', assignToUsername: 'admin' } }));
  const list = await tc('TC37', G3, 'Tạo danh sách hợp lệ', 'name = "Chợ sáng", assignToUsername = "member"', '00249',
    () => call('POST', '/shopping', { token: leader, body: { name: 'Chợ sáng', assignToUsername: 'member' } }));
  const listId = list.data.list.id;
  await tc('TC38', G3, 'Thêm nhiệm vụ với mảng rỗng', 'tasks = []', '00278', () => call('POST', '/shopping/task', { token: leader, body: { listId, tasks: [] } }));
  await tc('TC39', G3, 'Chỉ có thực phẩm chưa khai báo', 'tasks = [{foodName: "Sầu riêng"}]', '00285', () => call('POST', '/shopping/task', { token: leader, body: { listId, tasks: [{ foodName: 'Sầu riêng', quantity: 1 }] } }));
  const add = await tc('TC40', G3, 'Thêm 2 món, 1 món sai', 'tasks = [Cà chua 0.5, Sầu riêng 1]', '00287',
    () => call('POST', '/shopping/task', { token: leader, body: { listId, tasks: [{ foodName: 'Cà chua', quantity: 0.5 }, { foodName: 'Sầu riêng', quantity: 1 }] } }),
    (r) => { assert.equal(r.data.created.length, 1); assert.equal(r.data.failed.length, 1); return '1 món được thêm, 1 món báo lỗi riêng'; });
  await tc('TC41', G3, 'Thêm món đã có trong danh sách', 'tasks = [Cà chua 1]', '00285x', () => call('POST', '/shopping/task', { token: leader, body: { listId, tasks: [{ foodName: 'Cà chua', quantity: 1 }] } }));
  const taskId = add.data.created[0].id;
  const outsider = await login('con@gmail.com');
  await tc('TC42', G3, 'Người không được giao xác nhận mua', 'con xác nhận mua danh sách giao cho member', '00017',
    () => call('POST', '/shopping/purchase', { token: outsider, body: { listId, items: [{ itemId: taskId }] } }));
  const key = `idem-${Date.now()}`;
  const p1 = await tc('TC43', G3, 'Xác nhận mua kèm Idempotency-Key', 'items = [Cà chua, purchasedQuantity = 0.6]', '00312',
    () => call('POST', '/shopping/purchase', { token: member, body: { listId, items: [{ itemId: taskId, purchasedQuantity: 0.6 }] }, headers: { 'Idempotency-Key': key } }));
  await tc('TC44', G3, 'Gửi lại cùng Idempotency-Key (mất mạng)', 'lặp lại yêu cầu TC43', '00312',
    () => call('POST', '/shopping/purchase', { token: member, body: { listId, items: [{ itemId: taskId, purchasedQuantity: 0.6 }] }, headers: { 'Idempotency-Key': key } }),
    async (r) => {
      assert.deepEqual(r.data, p1.data);
      const ev = await call('GET', '/stats/events?type=purchase&limit=200', { token: leader });
      assert.equal(ev.data.events.filter((e) => e.foodName === 'Cà chua' && e.quantity === 0.6).length, 1);
      return 'Chỉ có 1 sự kiện mua được ghi nhận';
    });
  await tc('TC45', G3, 'Cất món đã mua vào tủ lạnh', 'itemId, useWithin = "2030-02-01", location = "cool"', '00202',
    () => call('POST', '/fridge/from-purchase', { token: member, body: { listId, items: [{ itemId: taskId, useWithin: '2030-02-01', location: 'cool' }] } }),
    (r) => assert.equal(r.data.list.items[0].status, 'in_fridge'));

  // ---------------- UC07, UC08 ----------------
  const G7 = 'UC07, UC08 Công thức và kế hoạch bữa ăn';
  await tc('TC46', G7, 'Tạo công thức thiếu tên món', 'foodName = "Thịt lợn", name = ""', '00351', () => call('POST', '/recipe', { token: leader, body: { foodName: 'Thịt lợn', name: '' } }));
  const rc = await tc('TC47', G7, 'Nội dung HTML chứa mã độc', 'htmlContent = "<p>Kho</p><script>alert(1)</script>"', '00357',
    () => call('POST', '/recipe', { token: leader, body: { foodName: 'Thịt lợn', name: 'Thịt kho', description: 'Ngon', htmlContent: '<p>Kho</p><script>alert(1)</script>', ingredients: [{ foodName: 'Thịt lợn', quantity: 0.5 }] } }),
    (r) => { assert.ok(!r.data.recipe.htmlContent.includes('script')); return 'Thẻ <script> đã bị loại bỏ'; });
  const today = new Date().toISOString().slice(0, 10);
  await tc('TC48', G7, 'Tên bữa không hợp lệ', 'period = "khuya"', '00316', () => call('POST', '/meal', { token: leader, body: { recipeId: rc.data.recipe.id, timestamp: today, period: 'khuya' } }));
  await tc('TC49', G7, 'Thành viên lập kế hoạch', 'member, period = "tối"', '00319', () => call('POST', '/meal', { token: member, body: { recipeId: rc.data.recipe.id, timestamp: today, period: 'tối' } }));
  const mp = await tc('TC50', G7, 'Lập kế hoạch hợp lệ', 'recipeId, timestamp = hôm nay, period = "tối"', '00322',
    () => call('POST', '/meal', { token: leader, body: { recipeId: rc.data.recipe.id, timestamp: today, period: 'tối' } }));
  await tc('TC51', G7, 'Đưa nguyên liệu thiếu vào danh sách', 'planId, newListName = "Thiếu cho thịt kho"', '00287',
    () => call('POST', '/meal/missing-to-shopping', { token: leader, body: { planId: mp.data.plan.id, newListName: 'Thiếu cho thịt kho' } }),
    (r) => assert.ok(r.data.list.items.some((i) => i.food.name === 'Thịt lợn')));

  // ---------------- Trợ lý AI ----------------
  const GA = 'Trợ lý AI';
  await tc('TC52', GA, 'Gửi tin nhắn rỗng', 'message = ""', '00400', () => call('POST', '/ai/chat', { token: leader, body: { message: '' } }));
  await tc('TC53', GA, 'Tin nhắn vượt 4000 ký tự (biên)', 'message = 4001 ký tự', '00401', () => call('POST', '/ai/chat', { token: leader, body: { message: 'a'.repeat(4001) } }));
  const c1 = await tc('TC54', GA, 'Hỏi đồ sắp hết hạn (công cụ đọc tự chạy)', 'message = "Tủ lạnh còn gì sắp hết hạn?"', '00410',
    () => call('POST', '/ai/chat', { token: leader, body: { message: 'Tủ lạnh còn gì sắp hết hạn?' } }), (r) => assert.equal(r.data.executedActions[0].tool, 'find_expiring_items'));
  const c2 = await tc('TC55', GA, 'Yêu cầu mua thêm (hành động ghi chờ xác nhận)', 'message = "Mua thêm cà chua và hành lá"', '00410',
    () => call('POST', '/ai/chat', { token: leader, body: { conversationId: c1.data.conversationId, message: 'Mua thêm cà chua và hành lá' } }),
    (r) => { assert.equal(r.data.pendingActions.length, 2); return '2 hành động proposed, hành động sau phụ thuộc hành động trước'; });
  const ids = c2.data.pendingActions.map((a) => a.actionId);
  await tc('TC56', GA, 'Xác nhận kèm tham số sửa sai', 'editedArguments: tasks = []', '00422',
    () => call('POST', '/ai/action/confirm', { token: leader, body: { actionIds: [ids[1]], editedArguments: { [ids[1]]: { listId: 1, tasks: [] } } } }));
  await tc('TC57', GA, 'Xác nhận cả hai hành động', 'actionIds = [tạo danh sách, thêm nhiệm vụ]', '00423',
    () => call('POST', '/ai/action/confirm', { token: leader, body: { actionIds: ids } }), (r) => assert.deepEqual(r.data.results.map((x) => x.resultCode), ['00249', '00287']));
  await tc('TC58', GA, 'Xác nhận lại hành động đã thực hiện', 'actionIds = [tạo danh sách]', '00424', () => call('POST', '/ai/action/confirm', { token: leader, body: { actionIds: [ids[0]] } }));
  await tc('TC59', GA, 'Xem hội thoại của người khác', 'member xem hội thoại của leader', '00403', () => call('GET', `/ai/conversation/${c1.data.conversationId}`, { token: member }));

  // ---------------- UC11 Quản trị ----------------
  const GQ = 'UC11 Quản trị hệ thống';
  await tc('TC60', GQ, 'Người dùng thường gọi API quản trị', 'member: GET admin/users/', '00019', () => call('GET', '/admin/users', { token: member }));
  await tc('TC61', GQ, 'Tạo đơn vị trùng tên', 'unitName = "KG"', '00113', () => call('POST', '/admin/unit', { token: admin, body: { unitName: 'KG' } }));
  await tc('TC62', GQ, 'Xóa đơn vị đang được dùng', 'unitName = "kg"', '00506', () => call('DELETE', '/admin/unit', { token: admin, body: { unitName: 'kg' } }));
  const lan = (await call('GET', '/admin/users?q=lananh', { token: admin })).data.users[0];
  await tc('TC63', GQ, 'Khóa tài khoản', 'userId = lananh, isActive = false', '00086', () => call('PUT', '/admin/users', { token: admin, body: { userId: lan.id, isActive: false } }));
  await tc('TC64', GQ, 'Tài khoản bị khóa đăng nhập', 'email = "lan@x.vn"', '00043', () => call('POST', '/user/login', { body: { email: 'lan@x.vn', password: 'secret1' } }));
});
