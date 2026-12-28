import { Router } from 'express';
import { sendWorkbook } from '../../lib/files.js';
import { checkIds, optionalText } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { closeIfOverdue } from '../sessions/service.js';
import { exportClass, exportOverview } from './exports.js';
import * as service from './service.js';

const overviewQuery = z.object({ semester: optionalText });

export function reportRoutes({ now }) {
  const router = Router();
  checkIds(router, 'id');
  router.use(requireRole('lecturer', 'admin'), async (req, res, next) => {
    await closeIfOverdue(now());
    next();
  });

  router.get('/lecturer-home', requireRole('lecturer'), async (req, res) => {
    res.json(await service.lecturerHome(req.user, now()));
  });
  router.get('/classes/:id', async (req, res) => {
    res.json(await service.classReport(req.params.id, req.user));
  });
  router.get('/classes/:id/export', async (req, res) => {
    const { fileName, buffer } = await exportClass(req.params.id, req.user);
    sendWorkbook(res, fileName, buffer);
  });

  router.use('/overview', requireRole('admin'), validate({ query: overviewQuery }));
  router.get('/overview', async (req, res) => {
    res.json(await service.overview(req.valid.query.semester));
  });
  router.get('/overview/export', async (req, res) => {
    const { fileName, buffer } = await exportOverview(req.valid.query.semester);
    sendWorkbook(res, fileName, buffer);
  });
  return router;
}
