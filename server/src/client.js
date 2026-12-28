import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { apiNotFound } from './middleware/errorHandler.js';

export const CLIENT_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));

// Phones reach the app at http://<LAN address>, so nothing here may insist on HTTPS, and headers
// that browsers only accept over HTTPS are left out.
export const securityHeaders = () =>
  helmet({
    strictTransportSecurity: false,
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: null,
        fontSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        // The QR scanner starts its worker from a blob.
        workerSrc: ["'self'", 'blob:'],
      },
    },
  });

// The built client, when there is one. During development Vite serves it instead.
export function clientFiles(folder) {
  const router = express.Router();
  if (!existsSync(join(folder, 'index.html'))) return router;
  router.use('/assets', express.static(join(folder, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use('/assets', apiNotFound);
  router.use(express.static(folder, { index: false }));
  router.get('/{*path}', (req, res) => {
    res.sendFile('index.html', { root: folder, headers: { 'Cache-Control': 'no-cache' } });
  });
  return router;
}
