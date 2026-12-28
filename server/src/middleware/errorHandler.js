import { AppError, notFound } from '../lib/errors.js';

export const apiNotFound = (req, res, next) => next(notFound('Không tìm thấy địa chỉ này'));

const DUPLICATE_MESSAGES = {
  code: 'Mã này đã được sử dụng',
  email: 'Email này đã được sử dụng',
};

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không đọc được');
  }
  if (error.type === 'entity.too.large') {
    return new AppError(413, 'TOO_LARGE', 'Dữ liệu gửi lên quá lớn');
  }
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern ?? {})[0] ?? '';
    const message = DUPLICATE_MESSAGES[field] ?? 'Dữ liệu đã tồn tại';
    return new AppError(409, 'DUPLICATE', message, [{ field, message }]);
  }
  console.error(error);
  return new AppError(500, 'INTERNAL', 'Hệ thống gặp lỗi, vui lòng thử lại');
}

// Express recognises an error handler by its four parameters.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const { status, code, message, details } = toAppError(error);
  return res.status(status).json({ error: { code, message, details } });
}
