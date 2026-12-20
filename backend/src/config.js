import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');

const env = process.env;
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

/** JWT secret: from env, else generated once and persisted in data/.jwt-secret so tokens survive restarts. */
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

/** Làm sạch DATABASE_URL dán từ bảng điều khiển: bỏ nháy, khoảng trắng, "DATABASE_URL=", "psql '...'". Sai định dạng -> báo rõ (không in mật khẩu). */
function cleanDatabaseUrl(raw) {
  if (!raw) return '';
  let v = String(raw).trim();
  v = v.replace(/^(export\s+)?DATABASE_URL\s*=\s*/i, '').replace(/^psql\s+/i, '').trim();
  v = v.replace(/^['"]+|['"]+$/g, '').trim();
  if (!/^postgres(ql)?:\/\/[^\s/@]+@[^\s/]+/i.test(v)) {
    throw new Error(
      'DATABASE_URL không hợp lệ: cần dạng postgresql://<người dùng>:<mật khẩu>@<máy chủ>/<tên csdl>?sslmode=require ' +
      `(giá trị hiện có ${String(raw).length} ký tự). ` +
      'Dán lại chuỗi kết nối, không kèm dấu nháy hay chữ "psql".',
    );
  }
  return v;
}

const aiApiKey = env.AI_API_KEY || env.ANTHROPIC_API_KEY || '';
const openaiKey = env.AI_API_KEY || env.OPENAI_API_KEY || '';
const openaiBase = (env.AI_BASE_URL || env.OPENAI_BASE_URL || '').replace(/\/+$/, '');
// AI_PROVIDER: anthropic | openai (mọi API tương thích OpenAI Chat Completions) | offline.
// Không đặt: có AI_BASE_URL/OPENAI_API_KEY -> openai; có khóa Anthropic -> anthropic; còn lại offline.
const aiProvider = (env.AI_PROVIDER
  || (openaiBase || env.OPENAI_API_KEY ? 'openai' : aiApiKey || env.ANTHROPIC_AUTH_TOKEN ? 'anthropic' : 'offline')).toLowerCase();

export const config = {
  port: Number(env.PORT) || 3001,
  host: env.HOST || '0.0.0.0',
  dataDir,
  uploadDir: path.join(dataDir, 'uploads'),
  /** Có DATABASE_URL -> dùng PostgreSQL server; không có -> PostgreSQL nhúng (PGlite) lưu ở data/pgdata. */
  databaseUrl: cleanDatabaseUrl(env.DATABASE_URL),
  pgliteDir: path.join(dataDir, 'pgdata'),
  seed: bool(env.SEED_DEMO_DATA, true),

  jwtSecret: jwtSecret(dataDir),
  accessTokenTtlSec: Number(env.ACCESS_TOKEN_TTL_SEC) || 15 * 60,
  refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS) || 30,
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 10,

  otpTtlMin: 10,
  otpMaxAttempts: 5,
  /** In mã OTP ra console (luôn bật khi chưa cấu hình SMTP). */
  logOtp: bool(env.LOG_OTP, !env.SMTP_HOST && !env.BREVO_API_KEY),
  /** Gửi email qua API HTTP của Brevo (cổng 443). Dùng khi host chặn cổng SMTP (ví dụ Render gói miễn phí). Ưu tiên hơn SMTP. */
  brevoApiKey: env.BREVO_API_KEY || '',
  mailFrom: env.MAIL_FROM || env.SMTP_FROM || env.SMTP_USER || '',
  smtp: env.SMTP_HOST
    ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT) || 587, secure: bool(env.SMTP_SECURE, false), user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM || env.SMTP_USER }
    : null,

  /**
   * Push notification (FCM). Khóa service account lấy từ tệp (FIREBASE_SERVICE_ACCOUNT_FILE, dùng khi chạy local)
   * hoặc nội dung JSON / base64 của nó (FIREBASE_SERVICE_ACCOUNT, dùng trên Render).
   * PUSH_PROVIDER: fcm | log (chỉ ghi log, dùng khi kiểm thử) | off. Mặc định: fcm nếu có khóa, ngược lại off.
   */
  push: {
    provider: (env.PUSH_PROVIDER || (env.FIREBASE_SERVICE_ACCOUNT_FILE || env.FIREBASE_SERVICE_ACCOUNT ? 'fcm' : 'off')).toLowerCase(),
    serviceAccountFile: env.FIREBASE_SERVICE_ACCOUNT_FILE || '',
    serviceAccount: env.FIREBASE_SERVICE_ACCOUNT || '',
    androidChannelId: 'pantrio_default',
  },

  ai: {
    provider: aiProvider, // anthropic | openai | offline
    model: env.AI_MODEL || (aiProvider === 'openai' ? 'gpt-4.1' : 'claude-opus-5-5'),
    apiKey: aiProvider === 'openai' ? openaiKey : aiApiKey,
    /** Chỉ dùng cho provider openai: địa chỉ gốc của API (đã gồm /v1), mặc định của OpenAI. */
    baseUrl: openaiBase || 'https://api.openai.com/v1',
    effort: env.AI_EFFORT || 'medium',
    maxToolCalls: 8,
    turnTimeoutMs: Number(env.AI_TURN_TIMEOUT_MS) || 60_000,
    maxRetriesPerTool: 2,
    actionTtlMin: 15,
    defaultDailyTokenLimit: 200_000,
    chatPerMinute: 20,
    compactAfterMessages: Number(env.AI_COMPACT_AFTER_MESSAGES) || 60,
  },
};
