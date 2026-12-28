import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from './helpers.js';

let folder, app;
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'client-'));
  mkdirSync(join(folder, 'assets'));
  writeFileSync(join(folder, 'index.html'), '<title>Trang web</title>');
  writeFileSync(join(folder, 'assets', 'app-1a2b.js'), 'const a = 1;');
  app = buildApp({ clientDir: folder });
});
afterAll(() => rmSync(folder, { recursive: true }));

it('answers a client route with the page, which browsers must not keep', async () => {
  for (const path of ['/', '/student/history', '/checkin?s=1&t=2']) {
    const response = await request(app).get(path);
    expect(response.status).toBe(200);
    expect(response.text).toContain('Trang web');
    expect(response.headers['cache-control']).toBe('no-cache');
  }
});

it('serves files with a hash in their name for good, and does not invent missing ones', async () => {
  const found = await request(app).get('/assets/app-1a2b.js');
  expect(found.headers['content-type']).toContain('javascript');
  expect(found.headers['cache-control']).toContain('immutable');
  const missing = await request(app).get('/assets/old.js');
  expect(missing.status).toBe(404);
  expect(missing.text).not.toContain('Trang web');
});

it('never answers an API address with the page', async () => {
  const response = await request(app).get('/api/x');
  expect(response.status).toBe(401);
  expect(response.headers['content-type']).toContain('json');
  expect(response.text).not.toContain('Trang web');
});

it('protects pages without forcing HTTPS, which a local address does not have', async () => {
  const { headers } = await request(app).get('/');
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  expect(headers['strict-transport-security']).toBeUndefined();
  expect(headers['x-content-type-options']).toBe('nosniff');
  // Browsers ignore these over plain HTTP and complain about them in the console.
  expect(headers['cross-origin-opener-policy']).toBeUndefined();
  expect(headers['origin-agent-cluster']).toBeUndefined();
});

it('works without a built client, as during development', async () => {
  const response = await request(buildApp({ clientDir: join(folder, 'none') })).get('/student');
  expect(response.status).toBe(404);
});
