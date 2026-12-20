// Lớp truy cập PostgreSQL dùng chung.
// - DATABASE_URL có giá trị: kết nối PostgreSQL server qua node-postgres (pool).
// - Không có: PostgreSQL nhúng (PGlite, chạy trong tiến trình, lưu ở data/pgdata) - không cần cài đặt gì thêm.
// Giao dịch được gắn vào AsyncLocalStorage nên mọi query() bên trong tx() tự động dùng cùng kết nối.
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const als = new AsyncLocalStorage();

// BIGINT/NUMERIC -> number, DATE -> 'YYYY-MM-DD' (không đổi múi giờ)
const INT8 = 20, NUMERIC = 1700, DATE = 1082;

let driver; // { query(sql, params), transaction(fn), close(), kind }

async function openPglite() {
  const { PGlite } = await import('@electric-sql/pglite');
  fs.mkdirSync(config.pgliteDir, { recursive: true });
  const db = new PGlite(config.pgliteDir, { parsers: { [INT8]: Number, [NUMERIC]: Number, [DATE]: (v) => v } });
  await db.waitReady;
  return {
    kind: `PGlite (PostgreSQL nhúng) tại ${config.pgliteDir}`,
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction((tx) => fn({ query: (s, p) => tx.query(s, p) })),
    close: () => db.close(),
  };
}

async function openPg() {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(INT8, Number);
  pg.types.setTypeParser(NUMERIC, Number);
  pg.types.setTypeParser(DATE, (v) => v);
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, idleTimeoutMillis: 30_000 });
  // Nhà cung cấp Postgres miễn phí (Neon, Supabase...) hay đóng kết nối nhàn rỗi: không để lỗi này làm sập tiến trình.
  pool.on('error', (e) => console.warn('[DB] Kết nối nhàn rỗi bị đóng:', e.message));
  await pool.query('select 1');
  return {
    kind: `PostgreSQL server (${new URL(config.databaseUrl).host})`,
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    transaction: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn({ query: (s, p) => client.query(s, p) });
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

export async function openDb() {
  driver = config.databaseUrl ? await openPg() : await openPglite();
  await driver.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  return driver.kind;
}

export const closeDb = () => driver?.close();

/** Chạy SQL (trong giao dịch hiện tại nếu có). Trả về mảng rows. */
export async function query(sql, params = []) {
  const conn = als.getStore() || driver;
  const res = await conn.query(sql, params);
  return res.rows;
}

export const one = async (sql, params) => (await query(sql, params))[0] ?? null;

/** Chạy fn trong một giao dịch; lồng nhau thì dùng lại giao dịch ngoài. */
export function tx(fn) {
  if (als.getStore()) return fn();
  const hooks = [];
  return driver.transaction((conn) => als.run(Object.assign(conn, { hooks }), fn)).then((out) => {
    for (const h of hooks) h(); // chỉ chạy sau khi COMMIT thành công
    return out;
  });
}

/** Chạy fn sau khi giao dịch hiện tại COMMIT (bị bỏ nếu ROLLBACK); ngoài giao dịch thì chạy ngay. Lỗi trong fn không lan ra ngoài. */
export function afterCommit(fn) {
  const run = () => Promise.resolve().then(fn).catch((e) => console.error('[afterCommit]', e.message));
  const s = als.getStore();
  if (s?.hooks) s.hooks.push(run);
  else run();
}

/** INSERT tiện lợi: insert('foods', {name, unit_id}) -> row đã chèn. */
export async function insert(table, values) {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  const cols = keys.map((k) => `"${k}"`).join(', ');
  const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
  return one(`INSERT INTO ${table} (${cols}) VALUES (${ph}) RETURNING *`, keys.map((k) => values[k]));
}

/** UPDATE theo id với các trường khác undefined. */
export async function update(table, id, values) {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  if (!keys.length) return one(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  const set = keys.map((k, i) => `"${k}" = $${i + 2}`).join(', ');
  return one(`UPDATE ${table} SET ${set} WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => values[k])]);
}
