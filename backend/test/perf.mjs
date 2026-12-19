// Đo thời gian phản hồi (NFR07): 100 người dùng đồng thời, mỗi người gửi liên tiếp các yêu cầu đọc và ghi.
// Chạy: node test/perf.mjs   (khởi động Backend tạm với CSDL riêng, không ảnh hưởng dữ liệu thật)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const USERS = Number(process.env.USERS) || 100;
const ROUNDS = Number(process.env.ROUNDS) || 10;
const PORT = 4300 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-perf-'));
const proc = spawn(process.execPath, ['src/server.js'], {
  cwd: path.resolve(import.meta.dirname, '..'),
  env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'offline', DATABASE_URL: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvlog = ''; proc.stdout.on('data', (d) => (srvlog += d)); proc.stderr.on('data', (d) => (srvlog += d));
process.on('uncaughtException', (e) => {
  console.error(e.message, '\n--- server log ---\n', srvlog.split('\n').filter((l) => !/ -> 2\d\d /.test(l)).slice(-30).join('\n'));
  proc.kill();
  process.exit(1);
});
try {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* chờ */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  const login = await (await fetch(`${BASE}/user/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'member@gmail.com', password: '123456' }) })).json();
  const H = { Authorization: `Bearer ${login.data.accessToken}`, 'Content-Type': 'application/json' };
  const lat = { read: [], write: [] };
  let errors = 0;
  const timed = async (kind, url, opts) => {
    const t = performance.now();
    const r = await fetch(BASE + url, { headers: H, ...opts });
    await r.json();
    if (!r.ok) errors++;
    lat[kind].push(performance.now() - t);
  };
  const t0 = performance.now();
  await Promise.all(Array.from({ length: USERS }, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await timed('read', '/fridge');
      await timed('read', '/shopping/item');
      await timed('read', '/meal');
      await timed('write', '/fridge', { method: 'POST', body: JSON.stringify({ foodName: 'Táo', quantity: 1, useWithin: '2030-01-01' }) });
    }
  }));
  const total = performance.now() - t0;
  const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const out = {};
  for (const k of ['read', 'write']) out[k] = { requests: lat[k].length, p50: Math.round(pct(lat[k], 0.5)), p95: Math.round(pct(lat[k], 0.95)), max: Math.round(Math.max(...lat[k])) };
  const result = { users: USERS, rounds: ROUNDS, totalRequests: lat.read.length + lat.write.length, errors, seconds: +(total / 1000).toFixed(1),
    throughput: Math.round((lat.read.length + lat.write.length) / (total / 1000)), ...out, node: process.version, platform: `${os.type()} ${os.release()}`, cpu: os.cpus()[0].model };
  console.log(JSON.stringify(result, null, 1));
  fs.mkdirSync(path.resolve(import.meta.dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.resolve(import.meta.dirname, 'results', 'perf.json'), JSON.stringify(result, null, 1));
} finally {
  proc.kill();
  setTimeout(() => fs.rmSync(DATA_DIR, { recursive: true, force: true }), 500);
}
