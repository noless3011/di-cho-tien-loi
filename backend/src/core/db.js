// Lớp truy cập PostgreSQL dùng chung.
// - Có DATABASE_URL: kết nối PostgreSQL server qua node-postgres (pool).
// - Không có: PostgreSQL nhúng (PGlite, chạy trong tiến trình, lưu ở data/pgdata) - không cần cài đặt gì.
// Giao dịch gắn vào AsyncLocalStorage nên mọi query() bên trong tx() tự động dùng cùng một kết nối.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { config } from './config.js';

const als = new AsyncLocalStorage();

// BIGINT/NUMERIC -> number, DATE -> 'YYYY-MM-DD' (không đổi múi giờ)
const INT8 = 20, NUMERIC = 1700, DATE = 1082;

let driver; // { kind, query(sql, params), exec(sql), transaction(fn), close() }

async function openPglite() {
  const { PGlite } = await import('@electric-sql/pglite');
  fs.mkdirSync(config.pgliteDir, { recursive: true });
  const db = new PGlite(config.pgliteDir, { parsers: { [INT8]: Number, [NUMERIC]: Number, [DATE]: (v) => v } });
  await db.waitReady;
  return {
    kind: `PGlite (PostgreSQL nhúng) tại ${config.pgliteDir}`,
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction((t) => fn({ query: (s, p) => t.query(s, p), exec: (s) => t.exec(s) })),
    close: () => db.close(),
  };
}

async function openPg() {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(INT8, Number);
  pg.types.setTypeParser(NUMERIC, Number);
  pg.types.setTypeParser(DATE, (v) => v);
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
  await pool.query('select 1');
  return {
    kind: `PostgreSQL server (${new URL(config.databaseUrl).host})`,
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    transaction: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn({ query: (s, p) => client.query(s, p), exec: (s) => client.query(s) });
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Mở kết nối CSDL. Trả về mô tả loại CSDL đang dùng. */
export async function openDb() {
  if (!driver) driver = config.databaseUrl ? await openPg() : await openPglite();
  return driver.kind;
}

export async function closeDb() {
  await driver?.close();
  driver = undefined;
}

/** Chạy SQL (trong giao dịch hiện tại nếu có). Trả về mảng rows. */
export async function query(sql, params = []) {
  const conn = als.getStore() || driver;
  const res = await conn.query(sql, params);
  return res.rows;
}

/** Lấy một dòng hoặc null. */
export const one = async (sql, params) => (await query(sql, params))[0] ?? null;

/** Chạy fn trong một giao dịch; lỗi thì rollback. Gọi lồng nhau thì dùng lại giao dịch ngoài. */
export function tx(fn) {
  if (als.getStore()) return fn();
  return driver.transaction((conn) => als.run(conn, fn));
}

/** INSERT tiện lợi: insert('users', { email, name }) -> dòng vừa chèn. Bỏ qua trường undefined. */
export async function insert(table, values) {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  const cols = keys.map((k) => `"${k}"`).join(', ');
  const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
  return one(`INSERT INTO ${table} (${cols}) VALUES (${ph}) RETURNING *`, keys.map((k) => values[k]));
}

/** UPDATE theo id với các trường khác undefined -> dòng sau khi sửa. */
export async function update(table, id, values) {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  if (!keys.length) return one(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  const set = keys.map((k, i) => `"${k}" = $${i + 2}`).join(', ');
  return one(`UPDATE ${table} SET ${set} WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => values[k])]);
}

// ======================= Migration & seed =======================

const sortedFiles = (dir, ext) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : [];

/**
 * Chạy các file db/migrations/*.sql chưa chạy, theo thứ tự tên file.
 * Mỗi file chạy trong một giao dịch và được ghi vào bảng schema_migrations.
 * Đã chạy rồi thì KHÔNG sửa file cũ - tạo file mới để thay đổi.
 */
export async function migrate({ log = console.log } = {}) {
  await driver.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await query('SELECT name FROM schema_migrations')).map((r) => r.name));
  const applied = [];
  for (const file of sortedFiles(config.migrationsDir, '.sql')) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(config.migrationsDir, file), 'utf8');
    await driver.transaction(async (conn) => {
      await conn.exec(sql);
      await conn.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    applied.push(file);
    log(`  migration: ${file}`);
  }
  return applied;
}

/**
 * Tạo dữ liệu mẫu khi CSDL chưa có người dùng nào: chạy lần lượt db/seeds/*.js.
 * Mỗi file export default async function ({ query, one, insert }) { ... }.
 */
export async function seedIfEmpty({ log = console.log, force = false } = {}) {
  if (!force && (await one('SELECT count(*)::int AS n FROM users')).n > 0) return false;
  for (const file of sortedFiles(config.seedsDir, '.js')) {
    const mod = await import(pathToFileURL(path.join(config.seedsDir, file)).href);
    await tx(() => mod.default({ query, one, insert, update }));
    log(`  seed: ${file}`);
  }
  return true;
}
