import { Router } from 'express';
import { checkIds, objectId, requiredText } from '../../lib/request.js';
import { DAY_MS } from '../../lib/time.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './service.js';

const MAX_DAYS = 200;

export const dateRange = {
  from: z.iso.date('Ngày bắt đầu không hợp lệ'),
  to: z.iso.date('Ngày kết thúc không hợp lệ'),
};
export const checkRange = ({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
  return days >= 0 && days <= MAX_DAYS;
};
export const RANGE_MESSAGE = `Khoảng ngày phải từ 1 đến ${MAX_DAYS} ngày`;

const instant = (message) =>
  z.iso.datetime({ offset: true, message }).transform((v) => new Date(v));

const meetingFields = z.object({
  startAt: instant('Giờ bắt đầu không hợp lệ'),
  endAt: instant('Giờ kết thúc không hợp lệ'),
  room: requiredText('Hãy nhập phòng học', 40),
});
const createBody = meetingFields.extend({ classId: objectId });
const updateBody = meetingFields.extend({ status: z.enum(['scheduled', 'cancelled']) }).partial();
const meetingsQuery = z
  .object({ ...dateRange, classId: objectId.optional() })
  .refine(checkRange, RANGE_MESSAGE);

export function meetingRoutes() {
  const router = Router();
  const adminOnly = requireRole('admin');
  checkIds(router, 'id');

  router.get('/', validate({ query: meetingsQuery }), async (req, res) => {
    res.json({ items: await service.listMeetings(req.valid.query, req.user) });
  });
  router.post('/', adminOnly, validate({ body: createBody }), async (req, res) => {
    res.status(201).json({ meeting: await service.createMeeting(req.valid.body) });
  });
  router.patch('/:id', adminOnly, validate({ body: updateBody }), async (req, res) => {
    res.json({ meeting: await service.updateMeeting(req.params.id, req.valid.body) });
  });
  return router;
}
