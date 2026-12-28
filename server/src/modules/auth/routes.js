import { Router } from 'express';
import { createFailureLimiter } from '../../lib/failureLimiter.js';
import { z } from '../../lib/zod.js';
import { clearLoginCookie, requireAuth, setLoginCookie } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { publicUser } from '../../models/User.js';
import * as service from './service.js';

const loginBody = z.object({
  identifier: z.string().trim().min(1, 'Hãy nhập mã số hoặc email').max(200),
  password: z.string().min(1, 'Hãy nhập mật khẩu').max(200),
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1, 'Hãy nhập mật khẩu hiện tại').max(200),
  newPassword: z.string().min(6, 'Mật khẩu mới cần ít nhất 6 ký tự').max(200),
});

export function authRoutes(ctx) {
  const router = Router();
  const limiter = createFailureLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

  router.post('/login', validate({ body: loginBody }), async (req, res) => {
    const user = await service.login(req.valid.body, limiter, ctx.now());
    setLoginCookie(req, res, user, ctx.config);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', (req, res) => {
    clearLoginCookie(req, res);
    res.status(204).end();
  });

  router.get('/me', requireAuth(ctx), (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  router.post(
    '/change-password',
    requireAuth(ctx),
    validate({ body: changePasswordBody }),
    async (req, res) => {
      const user = await service.changePassword(req.user, req.valid.body);
      setLoginCookie(req, res, user, ctx.config);
      res.json({ user: publicUser(user) });
    },
  );

  return router;
}
