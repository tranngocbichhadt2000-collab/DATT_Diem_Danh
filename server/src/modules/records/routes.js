import { Router } from 'express';
import { checkIds, listQuery, objectId } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { STATUSES } from '../../models/AttendanceRecord.js';
import { dateRange } from '../meetings/routes.js';
import { closeIfOverdue } from '../sessions/service.js';
import { listRecords } from './listService.js';
import * as service from './service.js';

const entry = z.object({
  studentId: objectId,
  // The status on the page being saved. An absence has no record, so no version shows it is new.
  from: z.enum(STATUSES).nullable(),
  status: z.enum(STATUSES, 'Hãy chọn trạng thái'),
  note: z.string().trim().max(300, 'Ghi chú tối đa 300 ký tự').optional(),
  version: z.number().int().min(0),
});
const recordsBody = z.object({
  entries: z
    .array(entry)
    .min(1, 'Chưa có thay đổi nào')
    .max(1000)
    .refine(
      (entries) => new Set(entries.map(({ studentId }) => studentId)).size === entries.length,
      'Có sinh viên bị lặp',
    ),
});

const listRecordsQuery = z.object({
  ...listQuery,
  from: dateRange.from.optional(),
  to: dateRange.to.optional(),
  classId: objectId.optional(),
  status: z.enum(STATUSES).optional(),
});

export function recordRoutes({ now }) {
  const router = Router();
  const staffOnly = requireRole('lecturer', 'admin');
  checkIds(router, 'id');

  router
    .route('/meetings/:id/records')
    .all(staffOnly)
    .get(async (req, res) => {
      await closeIfOverdue(now());
      res.json(await service.getRecords(req.params.id, req.user));
    })
    .put(validate({ body: recordsBody }), async (req, res) => {
      await closeIfOverdue(now());
      const { entries } = req.valid.body;
      res.json(await service.saveRecords(req.params.id, entries, req.user, now()));
    });
  router.get(
    '/records',
    requireRole('admin'),
    validate({ query: listRecordsQuery }),
    async (req, res) => {
      await closeIfOverdue(now());
      res.json(await listRecords(req.valid.query));
    },
  );
  return router;
}
