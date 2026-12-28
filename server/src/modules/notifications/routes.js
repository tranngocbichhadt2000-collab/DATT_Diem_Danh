import { Router } from 'express';
import { checkIds } from '../../lib/request.js';
import * as service from './service.js';

export function notificationRoutes({ now }) {
  const router = Router();
  checkIds(router, 'id');

  router.get('/', async (req, res) => {
    res.json(await service.listNotifications(req.user));
  });
  router.post('/read-all', async (req, res) => {
    await service.markAllRead(req.user, now());
    res.status(204).end();
  });
  router.post('/:id/read', async (req, res) => {
    await service.markRead(req.params.id, req.user, now());
    res.status(204).end();
  });
  return router;
}
