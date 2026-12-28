import { Router } from 'express';
import { AppError } from '../../lib/errors.js';
import { createFailureLimiter } from '../../lib/failureLimiter.js';
import { objectId } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { closeIfOverdue } from '../sessions/service.js';
import { checkIn } from './service.js';

const checkinBody = z.union([
  z.object({ sessionId: objectId, token: z.string().min(1).max(100) }),
  z.object({ code: z.string().regex(/^\d{6}$/, 'Mã gồm 6 chữ số') }),
]);

export function checkinRoutes({ now }) {
  const router = Router();
  const limiter = createFailureLimiter({ limit: 10, windowMs: 60_000 });

  router.post('/', requireRole('student'), validate({ body: checkinBody }), async (req, res) => {
    const time = now();
    if (!limiter.attempt(req.user.id, time)) {
      throw new AppError(
        429,
        'TOO_MANY_ATTEMPTS',
        'Bạn đã nhập sai quá nhiều lần. Hãy thử lại sau một phút',
      );
    }
    await closeIfOverdue(time);
    const result = await checkIn(req.valid.body, {
      student: req.user,
      deviceId: req.deviceId,
      now: time,
      onMatch: () => limiter.refund(req.user.id),
    });
    res.json(result);
  });
  return router;
}
