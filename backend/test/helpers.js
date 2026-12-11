// Khởi động backend trên CSDL tạm (không đụng dữ liệu thật) để kiểm thử. Dùng chung cho mọi file test.
//   import { startServer } from './helpers.js';
//   const srv = await startServer();  ... await srv.api('POST', '/user/login', { email, password }) ... await srv.stop();
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function startServer() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-test-'));
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = dataDir;
  process.env.DATABASE_URL = '';
  process.env.BCRYPT_ROUNDS = '4';

  const { openDb, closeDb, migrate, seedIfEmpty } = await import('../src/core/db.js');
  const { createApp } = await import('../src/app.js');
  const { outbox } = await import('../src/core/mailer.js');

  await openDb();
  await migrate({ log: () => {} });
  await seedIfEmpty({ log: () => {} });
  const { app } = await createApp({ quiet: true });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/it4788`;

  /** Gọi API, trả về { status, code, message, data }. */
  async function api(method, url, body, token) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, ...json };
  }

  /** Đăng nhập tài khoản mẫu (mật khẩu 123456), trả về accessToken. */
  async function login(email = 'leader@gmail.com', password = '123456') {
    const r = await api('POST', '/user/login', { email, password });
    if (r.status !== 200) throw new Error(`login ${email}: ${r.code} ${r.message}`);
    return r.data.accessToken;
  }

  async function stop() {
    await new Promise((r) => server.close(r));
    await closeDb();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  return { api, login, stop, outbox, base };
}
