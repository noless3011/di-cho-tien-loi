// Backend "Đi chợ tiện lợi" - chạy cục bộ: npm start
import fs from 'node:fs';
import express from 'express';
import { config } from './config.js';
import { openDb, closeDb } from './db/index.js';
import { seedIfEmpty } from './db/seed.js';
import { seedDefaultFoods } from './db/default-foods.js';
import { ApiError } from './lib/core.js';
import { buildRouter } from './routes.js';
import { startWorkers } from './ai/suggestions.js';
import { llmAvailable } from './ai/llm.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

// CORS: ứng dụng Flutter web chạy ở cổng khác (8080).
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Nhật ký truy cập ngắn gọn.
app.use((req, res, next) => {
  const t0 = Date.now();
  res.on('finish', () => {
    if (req.path !== '/health') console.log(`${req.method.padEnd(6)} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t0}ms)`);
  });
  next();
});

// DELETE có body (theo đặc tả API) - express.json() vẫn đọc body cho mọi phương thức.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

fs.mkdirSync(config.uploadDir, { recursive: true });
app.use('/uploads', express.static(config.uploadDir, { fallthrough: false, maxAge: '7d' }));

app.get(['/', '/health', '/it4788/health'], (_req, res) =>
  res.json({ code: '00000', message: 'Đi chợ tiện lợi API đang hoạt động', data: { ai: llmAvailable() ? `${config.ai.provider} (${config.ai.model})` : 'offline' } }),
);

// Đường dẫn gốc theo quy ước dự án là /it4788; giữ thêm đường dẫn gốc "/" cho ứng dụng.
const api = buildRouter();
app.use('/it4788', api);
app.use(api);

app.use((req, res) => res.status(404).json({ code: '00004', message: `Không có API ${req.method} ${req.path}`, data: null }));

// Lỗi nghiệp vụ -> mã phản hồi; lỗi khác -> 00008.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ code: err.code, message: err.message, data: err.data ?? null });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ code: '00025', message: 'Dữ liệu gửi lên không phải JSON hợp lệ', data: null });
  if (err.status === 404 && req.path.startsWith('/uploads/')) return res.status(404).json({ code: '00004', message: 'Không tìm thấy ảnh', data: null });
  if (err.code === '23505') return res.status(409).json({ code: '00008', message: 'Dữ liệu bị trùng, vui lòng thử lại', data: null });
  console.error(err);
  res.status(500).json({ code: '00008', message: 'Đã xảy ra lỗi máy chủ nội bộ, vui lòng thử lại.', data: null });
});

const dbKind = await openDb();
await seedIfEmpty();
await seedDefaultFoods();
startWorkers();

const server = app.listen(config.port, config.host, () => {
  console.log(`\n Đi chợ tiện lợi - Backend đang chạy tại http://localhost:${config.port}`);
  console.log(` CSDL: ${dbKind}`);
  console.log(` Trợ lý AI: ${llmAvailable() ? `${config.ai.provider} (${config.ai.model})` : 'chế độ ngoại tuyến (đặt AI_API_KEY trong backend/.env để dùng Claude hoặc API tương thích OpenAI)'}`);
  console.log(` Email/OTP: ${config.smtp ? `SMTP ${config.smtp.host}` : 'in ra console (chưa cấu hình SMTP)'}\n`);
});

async function shutdown() {
  server.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
