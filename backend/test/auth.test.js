// Kiểm thử UC01 (xác thực) và UC12 (tài khoản cá nhân).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

let srv;
before(async () => {
  srv = await startServer();
});
after(() => srv.stop());

test('health', async () => {
  const r = await srv.api('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.code, '00000');
});

test('đăng ký -> chưa xác minh không đăng nhập được -> xác minh -> đăng nhập', async () => {
  const email = 'moi@example.com';
  const reg = await srv.api('POST', '/user', { email, password: 'matkhau1', name: 'Người mới' });
  assert.equal(reg.status, 201);
  assert.equal(reg.code, '00035');
  assert.ok(reg.data.confirmToken);
  assert.ok(reg.data.user.username, 'tự sinh username');

  const dup = await srv.api('POST', '/user', { email, password: 'matkhau1', name: 'Người mới' });
  assert.equal(dup.code, '00032');

  const early = await srv.api('POST', '/user/login', { email, password: 'matkhau1' });
  assert.equal(early.code, '00044');

  const wrong = await srv.api('POST', '/user/verify-email', { token: reg.data.confirmToken, code: '000000' });
  const code = srv.outbox.findLast((m) => m.email === email).code;
  if (code !== '000000') assert.equal(wrong.code, '00054');

  const ok = await srv.api('POST', '/user/verify-email', { token: reg.data.confirmToken, code });
  assert.equal(ok.code, '00058');

  const login = await srv.api('POST', '/user/login', { email, password: 'matkhau1' });
  assert.equal(login.code, '00047');
  assert.ok(login.data.accessToken && login.data.refreshToken);
  assert.equal(login.data.user.email, email);
  assert.equal(login.data.user.password_hash, undefined);
});

test('kiểm tra dữ liệu đăng ký', async () => {
  assert.equal((await srv.api('POST', '/user', { email: 'a@b.com' })).code, '00025');
  assert.equal((await srv.api('POST', '/user', { email: 'sai', password: '123456', name: 'Tên hợp lệ' })).code, '00026');
  assert.equal((await srv.api('POST', '/user', { email: 'x@b.com', password: '123', name: 'Tên hợp lệ' })).code, '00027');
  assert.equal((await srv.api('POST', '/user', { email: 'x@b.com', password: '123456', name: 'ab' })).code, '00028');
});

test('đăng nhập sai', async () => {
  assert.equal((await srv.api('POST', '/user/login', { email: 'leader@gmail.com', password: 'saimatkhau' })).code, '00045');
  assert.equal((await srv.api('POST', '/user/login', { email: 'khongco@gmail.com', password: '123456' })).code, '00042');
  assert.equal((await srv.api('POST', '/user/login', {})).code, '00038');
});

test('token: thiếu, sai, làm mới một lần, đăng xuất', async () => {
  assert.equal((await srv.api('GET', '/user')).code, '00006');
  assert.equal((await srv.api('GET', '/user', null, 'abc')).code, '00012');

  const login = await srv.api('POST', '/user/login', { email: 'member@gmail.com', password: '123456' });
  const { refreshToken } = login.data;
  const r1 = await srv.api('POST', '/user/refresh-token', { refreshToken });
  assert.equal(r1.code, '00065');
  // Dùng lại refresh token cũ -> bị từ chối và thu hồi mọi phiên.
  const r2 = await srv.api('POST', '/user/refresh-token', { refreshToken });
  assert.equal(r2.code, '00061');
  const r3 = await srv.api('POST', '/user/refresh-token', { refreshToken: r1.data.refreshToken });
  assert.notEqual(r3.code, '00065');

  const l2 = await srv.api('POST', '/user/login', { email: 'member@gmail.com', password: '123456' });
  assert.equal((await srv.api('POST', '/user/logout', { refreshToken: l2.data.refreshToken })).code, '00050');
  assert.equal((await srv.api('POST', '/user/refresh-token', { refreshToken: l2.data.refreshToken })).code, '00061');
});

test('hồ sơ: xem, sửa, trùng username, đổi mật khẩu', async () => {
  const token = await srv.login('test1@gmail.com');
  const me = await srv.api('GET', '/user', null, token);
  assert.equal(me.code, '00089');
  assert.equal(me.data.user.username, 'test1');

  const upd = await srv.api('PUT', '/user', { name: 'Tên mới nè', gender: 'female' }, token);
  assert.equal(upd.code, '00086');
  assert.equal(upd.data.user.name, 'Tên mới nè');
  assert.equal((await srv.api('PUT', '/user', { username: 'leader' }, token)).code, '00084');
  assert.equal((await srv.api('PUT', '/user', { gender: 'abc' }, token)).code, '00078');

  assert.equal((await srv.api('POST', '/user/change-password', { oldPassword: 'sai1234', newPassword: '654321' }, token)).code, '00072');
  assert.equal((await srv.api('POST', '/user/change-password', { oldPassword: '123456', newPassword: '123456' }, token)).code, '00073');
  assert.equal((await srv.api('POST', '/user/change-password', { oldPassword: '123456', newPassword: '654321' }, token)).code, '00076');
  assert.equal((await srv.api('POST', '/user/login', { email: 'test1@gmail.com', password: '654321' })).code, '00047');
});

test('quên mật khẩu', async () => {
  const email = 'test2@gmail.com';
  const s = await srv.api('POST', '/user/send-password-reset-code', { email });
  assert.equal(s.code, '00048');
  const code = srv.outbox.findLast((m) => m.email === email && m.purpose === 'reset').code;
  const v = await srv.api('POST', '/user/verify-password-reset-code', { token: s.data.confirmToken, code });
  assert.ok(v.data.resetToken);
  assert.equal((await srv.api('POST', '/user/reset-password', { token: v.data.resetToken, newPassword: 'moi12345' })).code, '00068');
  assert.equal((await srv.api('POST', '/user/reset-password', { token: v.data.resetToken, newPassword: 'moi12345' })).code, '00055');
  assert.equal((await srv.api('POST', '/user/login', { email, password: 'moi12345' })).code, '00047');
});

test('xóa tài khoản', async () => {
  await srv.api('POST', '/user', { email: 'xoa@example.com', password: '123456', name: 'Sẽ bị xóa' });
  const code = srv.outbox.findLast((m) => m.email === 'xoa@example.com').code;
  const send = await srv.api('POST', '/user/send-verification-code', { email: 'xoa@example.com' });
  const code2 = srv.outbox.findLast((m) => m.email === 'xoa@example.com').code;
  assert.ok(code);
  await srv.api('POST', '/user/verify-email', { token: send.data.confirmToken, code: code2 });
  const token = await srv.login('xoa@example.com');
  assert.equal((await srv.api('DELETE', '/user', null, token)).code, '00092');
  assert.equal((await srv.api('POST', '/user/login', { email: 'xoa@example.com', password: '123456' })).code, '00042');
});

test('API không tồn tại', async () => {
  const r = await srv.api('GET', '/khong-co');
  assert.equal(r.status, 404);
  assert.equal(r.code, '00004');
});
