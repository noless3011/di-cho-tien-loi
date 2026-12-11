// Tải ảnh lên (multipart/form-data, trường "image"). Ảnh lưu ở data/uploads, phục vụ qua /uploads/<tên>.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from './config.js';
import { ApiError } from './response.js';

const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    // Một số client gửi application/octet-stream: đoán theo đuôi tệp.
    if (file.mimetype === 'application/octet-stream') {
      file.mimetype = BY_EXT[path.extname(file.originalname || '').toLowerCase()] ?? file.mimetype;
    }
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new ApiError(400, '00158', 'Đăng tải ảnh thất bại: chỉ nhận ảnh jpg, png, webp, gif'));
  },
});

/**
 * Middleware nhận một ảnh ở trường "image" (không bắt buộc). Ảnh nằm ở req.file.
 *   router.post('/food', requireAuth, imageUpload, handle((req) => svc.create(req.user, req.body, saveImage(req.file))))
 */
export const imageUpload = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof ApiError) return next(err);
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, '00503'));
    next(new ApiError(400, '00158'));
  });

/** Lưu ảnh từ req.file, trả về đường dẫn "/uploads/<tên>" (null nếu không có ảnh). */
export function saveImage(file) {
  if (!file?.buffer?.length) return null;
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const name = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${IMAGE_EXT[file.mimetype] ?? '.jpg'}`;
  fs.writeFileSync(path.join(config.uploadDir, name), file.buffer);
  return `/uploads/${name}`;
}

/** Xóa ảnh cũ đã lưu (bỏ qua nếu không tồn tại). */
export function removeImage(url) {
  if (!url?.startsWith('/uploads/')) return;
  fs.rm(path.join(config.uploadDir, path.basename(url)), { force: true }, () => {});
}
