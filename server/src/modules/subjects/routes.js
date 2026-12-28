import { Router } from 'express';
import { checkIds, listQuery, requiredText } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './service.js';

const subjectBody = z.object({
  code: requiredText('Hãy nhập mã môn', 30),
  name: requiredText('Hãy nhập tên môn'),
  credits: z
    .number('Số tín chỉ phải là số')
    .int('Số tín chỉ phải là số nguyên')
    .min(1, 'Số tín chỉ từ 1 đến 20')
    .max(20, 'Số tín chỉ từ 1 đến 20'),
});

export function subjectRoutes() {
  const router = Router();
  router.use(requireRole('admin'));
  checkIds(router, 'id');

  router.get('/', validate({ query: z.object(listQuery) }), async (req, res) => {
    res.json(await service.listSubjects(req.valid.query));
  });
  router.post('/', validate({ body: subjectBody }), async (req, res) => {
    res.status(201).json({ subject: await service.createSubject(req.valid.body) });
  });
  router.patch('/:id', validate({ body: subjectBody.partial() }), async (req, res) => {
    res.json({ subject: await service.updateSubject(req.params.id, req.valid.body) });
  });
  router.delete('/:id', async (req, res) => {
    await service.deleteSubject(req.params.id);
    res.status(204).end();
  });
  return router;
}
