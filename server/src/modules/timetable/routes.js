import { Router } from 'express';
import { receiveFile, sendWorkbook } from '../../lib/files.js';
import { requireRole } from '../../middleware/auth.js';
import * as service from './service.js';

export function timetableRoutes({ now }) {
  const router = Router();
  router.use(requireRole('admin'));

  router.get('/template', async (req, res) => {
    sendWorkbook(res, 'mau-thoi-khoa-bieu.xlsx', await service.template());
  });
  router.post('/preview', receiveFile, async (req, res) => {
    const rows = await service.parseTimetable(req.file.buffer);
    res.json(await service.previewTimetable(rows, now()));
  });
  router.post('/confirm', receiveFile, async (req, res) => {
    const rows = await service.parseTimetable(req.file.buffer);
    res.json(await service.confirmTimetable(rows, now()));
  });
  return router;
}
