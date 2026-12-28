import cookieParser from 'cookie-parser';
import express from 'express';
import { CLIENT_DIR, clientFiles, securityHeaders } from './client.js';
import { deviceCookie, requireAuth, requireOwnPassword } from './middleware/auth.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import { authRoutes } from './modules/auth/routes.js';
import { checkinRoutes } from './modules/checkin/routes.js';
import { classRoutes } from './modules/classes/routes.js';
import { meRoutes } from './modules/me/routes.js';
import { meetingRoutes } from './modules/meetings/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { recordRoutes } from './modules/records/routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { sessionRoutes } from './modules/sessions/routes.js';
import { subjectRoutes } from './modules/subjects/routes.js';
import { timetableRoutes } from './modules/timetable/routes.js';
import { userRoutes } from './modules/users/routes.js';

export function createApp({ now = () => new Date(), config, clientDir = CLIENT_DIR }) {
  const ctx = { now, config };
  const app = express();
  app.disable('x-powered-by');
  // Hosting platforms end HTTPS in front of the app and report it in X-Forwarded-Proto.
  app.set('trust proxy', 1);
  app.use(securityHeaders());

  const api = express.Router();
  api.use(express.json({ limit: '200kb' }), cookieParser(), deviceCookie);
  api.use('/auth', authRoutes(ctx));
  api.use(requireAuth(ctx), requireOwnPassword);
  api.use('/users', userRoutes(ctx));
  api.use('/subjects', subjectRoutes(ctx));
  api.use('/classes', classRoutes(ctx));
  api.use('/meetings', meetingRoutes(ctx));
  api.use('/timetable', timetableRoutes(ctx));
  api.use('/notifications', notificationRoutes(ctx));
  api.use('/me', meRoutes(ctx));
  api.use('/checkin', checkinRoutes(ctx));
  api.use('/reports', reportRoutes(ctx));
  api.use(sessionRoutes(ctx));
  api.use(recordRoutes(ctx));
  api.use(apiNotFound);

  app.use('/api', api);
  app.use(clientFiles(clientDir));
  app.use(errorHandler);
  return app;
}
