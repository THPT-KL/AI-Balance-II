// Lỗi nghiệp vụ có mã HTTP và thông báo tiếng Việt thân thiện.
export class AppError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
export const badRequest = (msg, code = 'BAD_REQUEST', extra) => new AppError(400, code, msg, extra);
export const unauthorized = (msg = 'Bạn cần tham gia hoặc đăng nhập trước.') => new AppError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này.') => new AppError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Không tìm thấy nội dung này.') => new AppError(404, 'NOT_FOUND', msg);
export const conflict = (msg, code = 'CONFLICT') => new AppError(409, code, msg);
