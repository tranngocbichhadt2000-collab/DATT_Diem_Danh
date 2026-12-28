import { Router } from 'express';
import { checkIds, listQuery, objectId, optionalText, requiredText } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { closeIfOverdue } from '../sessions/service.js';
import * as service from './service.js';

const classBody = z.object({
  code: requiredText('Hãy nhập mã lớp học phần', 40),
  subjectId: objectId,
  lecturerId: objectId,
  semester: requiredText('Hãy nhập học kỳ', 40),
  absenceLimitPercent: z
    .number('Ngưỡng vắng phải là số')
    .min(1, 'Ngưỡng vắng từ 1 đến 100%')
    .max(100, 'Ngưỡng vắng từ 1 đến 100%')
    .optional(),
});
const classChanges = classBody.partial().extend({ moveResults: z.boolean().optional() });
const classesQuery = z.object({ ...listQuery, semester: optionalText });
const studentsBody = z.object({ codes: z.array(z.string().trim().max(30)).max(500) });

export function classRoutes({ now }) {
  const router = Router();
  const adminOnly = requireRole('admin');
  checkIds(router, 'id', 'studentId');

  router.get('/', validate({ query: classesQuery }), async (req, res) => {
    res.json(await service.listClasses(req.valid.query, req.user));
  });
  router.get('/semesters', async (req, res) => {
    res.json({
      items: await service.listSemesters(req.user),
      current: await service.currentSemester(service.visibleTo(req.user), now()),
    });
  });
  router.get('/:id', async (req, res) => {
    res.json({ class: await service.getClassDetail(req.params.id, req.user) });
  });
  router.post('/', adminOnly, validate({ body: classBody }), async (req, res) => {
    res.status(201).json({ class: await service.createClass(req.valid.body) });
  });
  router.patch('/:id', adminOnly, validate({ body: classChanges }), async (req, res) => {
    res.json({ class: await service.updateClass(req.params.id, req.valid.body, now()) });
  });
  router.delete('/:id', adminOnly, async (req, res) => {
    await service.deleteClass(req.params.id, req.user);
    res.status(204).end();
  });
  router.post('/:id/students', adminOnly, validate({ body: studentsBody }), async (req, res) => {
    // A session that has run out counts the class as it was then, so it closes first.
    await closeIfOverdue(now());
    res.json(await service.addStudents(req.params.id, req.valid.body.codes, req.user));
  });
  router.delete('/:id/students/:studentId', adminOnly, async (req, res) => {
    await closeIfOverdue(now());
    await service.removeStudent(req.params.id, req.params.studentId, req.user);
    res.status(204).end();
  });
  return router;
}
