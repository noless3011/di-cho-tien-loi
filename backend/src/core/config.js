// Cấu hình đọc từ biến môi trường (.env). Mọi module dùng chung đối tượng `config`.
import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Thư mục backend/ */
export const ROOT = path.resolve(here, '..', '..');

const env = process.env;
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

/** JWT secret: lấy từ env, nếu không có thì sinh một lần và lưu ở data/.jwt-secret để token còn hiệu lực sau khi khởi động lại. */
function jwtSecret(dataDir) {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  const file = path.join(dataDir, '.jwt-secret');
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    fs.mkdirSync(dataDir, { recursive: true });
    const s = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(file, s);
    return s;
  }
}

const dataDir = path.resolve(ROOT, env.DATA_DIR || 'data');

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT) || 3001,
  host: env.HOST || '0.0.0.0',
  /** Đường dẫn gốc của mọi API (theo tài liệu đặc tả). */
  basePath: '/it4788',

  dataDir,
  uploadDir: path.join(dataDir, 'uploads'),
  migrationsDir: path.join(ROOT, 'db', 'migrations'),
  seedsDir: path.join(ROOT, 'db', 'seeds'),

  /** Có DATABASE_URL -> PostgreSQL server; không có -> PostgreSQL nhúng (PGlite) lưu ở data/pgdata. */
  databaseUrl: env.DATABASE_URL || '',
  pgliteDir: path.join(dataDir, 'pgdata'),
  seed: bool(env.SEED_DEMO_DATA, true),

  jwtSecret: jwtSecret(dataDir),
  accessTokenTtlSec: Number(env.ACCESS_TOKEN_TTL_SEC) || 15 * 60,
  refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS) || 30,
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 10,

  otpTtlMin: 10,
  otpMaxAttempts: 5,
  /** In mã xác minh ra console (mặc định bật khi chưa cấu hình SMTP). */
  logOtp: bool(env.LOG_OTP, !env.SMTP_HOST),
  smtp: env.SMTP_HOST
    ? {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT) || 587,
        secure: bool(env.SMTP_SECURE, false),
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: env.SMTP_FROM || env.SMTP_USER,
      }
    : null,

  /** Giới hạn tần suất mặc định cho mỗi IP (mã 00024). */
  rateLimit: { windowMs: 60_000, max: Number(env.RATE_LIMIT_PER_MIN) || 300, authMax: Number(env.AUTH_RATE_LIMIT_PER_MIN) || 30 },
};
