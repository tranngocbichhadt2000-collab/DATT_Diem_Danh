import { AppError } from '../lib/errors.js';

// Parsed values land in req.valid.{body,query,params}; handlers never read the raw input.
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map(({ path, message }) => ({
        field: path.join('.'),
        message,
      }));
      return next(
        new AppError(400, 'VALIDATION', details[0]?.message ?? 'Dữ liệu không hợp lệ', details),
      );
    }
    req.valid[part] = result.data;
  }
  return next();
};
