// Tạo Express app (tách khỏi server.js để kiểm thử dùng lại).
import fs from 'node:fs';
import express from 'express';
import { config } from './core/config.js';
import { ApiError } from './core/response.js';
import { rateLimit } from './core/rateLimit.js';
import { loadModules } from './core/router.js';

export async function createApp({ quiet = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // CORS: ứng dụng Flutter web chạy ở cổng khác.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Nhật ký truy cập ngắn gọn.
  if (!quiet) {
    app.use((req, res, next) => {
      const t0 = Date.now();
      res.on('finish', () => {
        if (!req.path.endsWith('/health')) console.log(`${req.method.padEnd(6)} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t0}ms)`);
      });
      next();
    });
  }

  // Theo đặc tả, phần lớn API gửi x-www-form-urlencoded; một số gửi JSON. DELETE cũng có body.
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  fs.mkdirSync(config.uploadDir, { recursive: true });
  app.use('/uploads', express.static(config.uploadDir, { fallthrough: false, maxAge: '7d' }));

  const api = express.Router();
  api.use(rateLimit());
  api.get('/health', (_req, res) => res.json({ code: '00000', message: 'Đi chợ tiện lợi API đang hoạt động', data: null }));
  const { router, loaded } = await loadModules();
  api.use(router);
  app.use(config.basePath, api);

  app.use((req, res) => res.status(404).json({ code: '00004', message: `Không có API ${req.method} ${req.path}`, data: null }));

  // Lỗi nghiệp vụ -> mã phản hồi; lỗi khác -> 00008.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof ApiError) return res.status(err.status).json({ code: err.code, message: err.message, data: err.data ?? null });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ code: '00025', message: 'Dữ liệu gửi lên không phải JSON hợp lệ', data: null });
    if (err.status === 404 && req.path.startsWith('/uploads/')) return res.status(404).json({ code: '00004', message: 'Không tìm thấy ảnh', data: null });
    console.error(err);
    res.status(500).json({ code: '00008', message: 'Đã xảy ra lỗi máy chủ nội bộ, vui lòng thử lại.', data: null });
  });

  return { app, modules: loaded };
}
