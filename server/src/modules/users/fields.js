import { optionalText, requiredText } from '../../lib/request.js';
import { z } from '../../lib/zod.js';

export const userFields = {
  code: requiredText('Hãy nhập mã số', 30),
  fullName: requiredText('Hãy nhập họ tên', 100),
  email: z.email('Email không hợp lệ').max(200),
  adminClass: optionalText,
};
