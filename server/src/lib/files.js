import multer from 'multer';
import { AppError } from './errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
}).single('file');

// Puts the uploaded file's bytes in req.file.buffer.
export function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, 'TOO_LARGE', 'File không được vượt quá 5 MB'));
    }
    if (error || !req.file) {
      return next(new AppError(400, 'INVALID_FILE', 'Hãy chọn một file Excel .xlsx'));
    }
    return next();
  });
}

export function sendWorkbook(res, fileName, buffer) {
  res.attachment(fileName);
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
}
