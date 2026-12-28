import { Router } from 'express';
import { objectId } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { closeIfOverdue } from '../sessions/service.js';
import { myAttendance } from './service.js';

const attendanceQuery = z.object({ classId: objectId.optional() });

export function meRoutes({ now }) {
  const router = Router();
  router.get(
    '/attendance',
    requireRole('student'),
    validate({ query: attendanceQuery }),
    async (req, res) => {
      await closeIfOverdue(now());
      res.json(await myAttendance(req.user, req.valid.query, now()));
    },
  );
  return router;
}
