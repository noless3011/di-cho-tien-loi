// Giới hạn tần suất theo IP (bộ nhớ trong tiến trình). Vượt ngưỡng -> 429, mã 00024.
import { config } from './config.js';
import { ApiError } from './response.js';

/**
 * rateLimit({ max: 30 }) -> middleware. Mỗi lần gọi tạo một bộ đếm riêng.
 *   router.post('/user/login', rateLimit({ max: 10 }), handle(...))
 */
export function rateLimit({ windowMs = config.rateLimit.windowMs, max = config.rateLimit.max, key = (req) => req.ip } = {}) {
  const hits = new Map(); // key -> { count, resetAt }
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    if (config.env === 'test') return next();
    const k = key(req);
    const now = Date.now();
    let h = hits.get(k);
    if (!h || h.resetAt <= now) {
      h = { count: 0, resetAt: now + windowMs };
      hits.set(k, h);
    }
    h.count += 1;
    if (h.count > max) {
      res.setHeader('Retry-After', Math.ceil((h.resetAt - now) / 1000));
      return next(new ApiError(429, '00024'));
    }
    next();
  };
}
