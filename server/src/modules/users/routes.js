import { Router } from 'express';
import { receiveFile, sendWorkbook } from '../../lib/files.js';
import { checkIds, listQuery, optionalText } from '../../lib/request.js';
import { z } from '../../lib/zod.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { ROLES } from '../../models/User.js';
import { userFields } from './fields.js';
import * as importService from './importService.js';
import * as service from './service.js';

const createBody = z.object({ ...userFields, role: z.enum(ROLES) });
// Without its default: an edit that does not mention the class must not clear it.
const adminClass = userFields.adminClass.unwrap();
const updateBody = z.object({ ...userFields, adminClass, active: z.boolean() }).partial();
const usersQuery = z.object({
  ...listQuery,
  semester: optionalText,
  role: z.enum(ROLES).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export function userRoutes() {
  const router = Router();
  router.use(requireRole('admin'));
  checkIds(router, 'id');

  router.get('/', validate({ query: usersQuery }), async (req, res) => {
    res.json(await service.listUsers(req.valid.query));
  });
  router.post('/', validate({ body: createBody }), async (req, res) => {
    res.status(201).json(await service.createUser(req.valid.body));
  });
  router.patch('/:id', validate({ body: updateBody }), async (req, res) => {
    res.json({ user: await service.updateUser(req.params.id, req.valid.body, req.user) });
  });
  router.post('/:id/reset-password', async (req, res) => {
    res.json(await service.resetPassword(req.params.id, req.user));
  });

  router.get('/import/template', async (req, res) => {
    sendWorkbook(res, 'mau-tai-khoan.xlsx', await importService.template());
  });
  router.post('/import/preview', receiveFile, async (req, res) => {
    const rows = await importService.parseUsers(req.file.buffer);
    res.json(await importService.previewUsers(rows));
  });
  router.post('/import/confirm', receiveFile, async (req, res) => {
    const rows = await importService.parseUsers(req.file.buffer);
    res.json(await importService.confirmUsers(rows));
  });
  return router;
}
