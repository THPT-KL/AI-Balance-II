import rateLimit from 'express-rate-limit';
import { AppError, badRequest } from '../utils/errors.js';
import { ZodError } from 'zod';

// Mọi yêu cầu ghi dữ liệu (POST/PUT/PATCH/DELETE) phải có header này.
// Trình duyệt không cho trang web khác tự thêm header tùy chỉnh khi chưa được phép (CORS), nên đây là lớp chống CSRF bổ sung cho cookie SameSite.
export function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'ai-balance') {
    return next(new AppError(403, 'CSRF', 'Yêu cầu không hợp lệ.'));
  }
  next();
}

export function makeLimiter({ windowMs, limit, message }, factor = 1) {
  return rateLimit({
    windowMs,
    limit: Math.max(1, Math.round(limit * factor)),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
    },
  });
}

export function createLimiters(factor = 1) {
  const min = 60_000;
  return {
    general: makeLimiter({ windowMs: 15 * min, limit: 1500, message: 'Bạn thao tác quá nhanh, hãy thử lại sau ít phút.' }, factor),
    join: makeLimiter({ windowMs: 60 * min, limit: 15, message: 'Đã tạo quá nhiều hồ sơ từ địa chỉ này. Hãy thử lại sau.' }, factor),
    recover: makeLimiter({ windowMs: 15 * min, limit: 10, message: 'Nhập sai mã quá nhiều lần. Hãy thử lại sau 15 phút.' }, factor),
    adminLogin: makeLimiter({ windowMs: 15 * min, limit: 8, message: 'Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.' }, factor),
    write: makeLimiter({ windowMs: 10 * min, limit: 300, message: 'Bạn thao tác quá nhanh, hãy thử lại sau ít phút.' }, factor),
  };
}

export function notFoundApi(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Đường dẫn không tồn tại.'));
}

// Bộ xử lý lỗi cuối cùng: không bao giờ trả chi tiết kỹ thuật cho người dùng.
export function errorHandler(logger = console) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return res.status(400).json({ error: { code: 'VALIDATION', message: first?.message || 'Thông tin gửi lên chưa hợp lệ.', field: first?.path?.join('.') } });
    }
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.extra } });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Dữ liệu gửi lên không đúng định dạng.' } });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Dữ liệu gửi lên quá lớn.' } });
    }
    logger.error(`[lỗi] ${req.method} ${req.originalUrl}:`, err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Có lỗi xảy ra phía máy chủ. Hãy thử lại sau.' } });
  };
}

export { badRequest };
