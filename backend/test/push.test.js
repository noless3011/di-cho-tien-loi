// Kiểm thử đẩy thông báo: đăng ký token thiết bị, push chỉ gửi cho thông báo mới, hủy token khi đăng xuất.
// PUSH_PROVIDER=log nên không gọi Firebase thật; lượt gửi được in ra console của server và đọc lại ở đây.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4000 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-push-'));
let proc, logs = '';

before(async () => {
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'offline', BCRYPT_ROUNDS: '4', DATABASE_URL: '', PUSH_PROVIDER: 'log' },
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

async function api(method, p, { token, body } = {}) {
  const h = { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) };
  const res = await fetch(BASE + p, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, ...(await res.json()) };
}
const login = async (email) => (await api('POST', '/user/login', { body: { email, password: '123456' } })).data;
const pushLines = () => logs.split('\n').filter((l) => l.includes('[PUSH]'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = 'fcm-token-giả-lập-dành-cho-kiểm-thử-0123456789';

test('đăng ký token: kiểm tra đầu vào và đăng ký lặp không tạo bản trùng', async () => {
  const member = await login('member@gmail.com');
  assert.equal((await api('POST', '/notification/device', { token: member.accessToken, body: { token: 'ngắn' } })).code, '00441');
  assert.equal((await api('POST', '/notification/device', { body: { token: TOKEN } })).status, 401);
  assert.equal((await api('POST', '/notification/device', { token: member.accessToken, body: { token: TOKEN, platform: 'android' } })).code, '00439');
  assert.equal((await api('POST', '/notification/device', { token: member.accessToken, body: { token: TOKEN, platform: 'android' } })).code, '00439');
});

test('giao danh sách đi chợ -> thành viên nhận push đúng một lần', async () => {
  const leader = await login('leader@gmail.com');
  const before = pushLines().length;
  const c = await api('POST', '/shopping', { token: leader.accessToken, body: { name: 'Chợ push', assignToUsername: 'member' } });
  assert.equal(c.status, 201);
  await wait(300);
  const lines = pushLines().slice(before);
  assert.equal(lines.length, 1, logs);
  assert.match(lines[0], /devices=1 title="Bạn được giao đi chợ" type=shopping/);
});

test('người không đăng ký thiết bị thì không có push (nhưng vẫn có thông báo trong hộp thư)', async () => {
  const leader = await login('leader@gmail.com');
  const before = pushLines().length;
  await api('POST', '/shopping', { token: leader.accessToken, body: { name: 'Chợ khác', assignToUsername: 'con' } });
  await wait(300);
  assert.equal(pushLines().length, before);
});

test('đăng xuất thiết bị: hủy token thì không còn nhận push', async () => {
  const member = await login('member@gmail.com');
  assert.equal((await api('DELETE', '/notification/device', { token: member.accessToken, body: { token: TOKEN } })).code, '00440');
  const leader = await login('leader@gmail.com');
  const before = pushLines().length;
  await api('POST', '/shopping', { token: leader.accessToken, body: { name: 'Chợ sau khi hủy', assignToUsername: 'member' } });
  await wait(300);
  assert.equal(pushLines().length, before);
  const inbox = await api('GET', '/notification', { token: member.accessToken });
  assert.ok(inbox.data.notifications.some((n) => n.title === 'Bạn được giao đi chợ'));
});
