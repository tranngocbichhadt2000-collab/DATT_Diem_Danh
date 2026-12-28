import { Router } from 'express';
import { checkIds } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './service.js';

const minutes = (min) =>
  z
    .number('Số phút phải là số')
    .int('Số phút phải là số nguyên')
    .min(min, `Số phút từ ${min} đến 180`)
    .max(180, `Số phút từ ${min} đến 180`);
const openBody = z.object({
  durationMinutes: minutes(1).default(15),
  lateAfterMinutes: minutes(0).default(10),
});
const reopenBody = z.object({ durationMinutes: minutes(1).default(15) });

export function sessionRoutes({ now, config }) {
  const router = Router();
  const lecturerOnly = requireRole('lecturer');
  checkIds(router, 'id');

  router.post(
    '/meetings/:id/session',
    lecturerOnly,
    validate({ body: openBody }),
    async (req, res) => {
      const session = await service.openSession(req.params.id, req.valid.body, req.user, now());
      res.status(201).json({ session });
    },
  );
  router.get('/sessions/:id/live', lecturerOnly, async (req, res) => {
    await service.closeIfOverdue(now());
    res.json(await service.liveView(req.params.id, req.user, now()));
  });
  router.post('/sessions/:id/close', lecturerOnly, async (req, res) => {
    await service.closeByLecturer(req.params.id, req.user, now());
    res.status(204).end();
  });
  router.post(
    '/sessions/:id/reopen',
    lecturerOnly,
    validate({ body: reopenBody }),
    async (req, res) => {
      await service.closeIfOverdue(now());
      const session = await service.reopenSession(req.params.id, req.valid.body, req.user, now());
      res.json({ session });
    },
  );
  router.get('/network-addresses', lecturerOnly, (req, res) => {
    res.json({ publicUrl: config.publicUrl, addresses: service.networkAddresses() });
  });
  return router;
}
