import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requireRole } from '../src/middleware/auth.js';
import { buildApp, fakeClock, loginAs, makeUser, PASSWORD, useDatabase } from './helpers.js';

useDatabase();

const login = (app, identifier, password = PASSWORD) =>
  request(app).post('/api/auth/login').send({ identifier, password });

describe('login', () => {
  it('logs in with code or email', async () => {
    const app = buildApp();
    const user = await makeUser({ code: 'SV001', email: 'an@example.com' });
    for (const identifier of ['sv001', ' SV001 ', 'An@Example.com']) {
      const response = await login(app, identifier);
      expect(response.status).toBe(200);
      expect(response.body.user).toMatchObject({ id: user.id, role: 'student' });
      expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    }
  });

  it('rejects a wrong password and an unknown account with the same error', async () => {
    const app = buildApp();
    await makeUser({ code: 'SV001' });
    const wrong = await login(app, 'SV001', 'nope');
    const unknown = await login(app, 'SV999', 'nope');
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('limits failed logins per identifier', async () => {
    const now = fakeClock('2026-12-23T01:00:00Z');
    const app = buildApp({ now });
    await makeUser({ code: 'SV001' });
    await makeUser({ code: 'SV002' });
    for (let i = 0; i < 10; i += 1) expect((await login(app, 'SV001', 'nope')).status).toBe(401);
    expect((await login(app, 'sv001 ')).status).toBe(429);
    expect((await login(app, 'SV002')).status).toBe(200);
    now.advance(15 * 60 * 1000);
    expect((await login(app, 'SV001')).status).toBe(200);
  });

  it('counts parallel guesses, and guesses by code and by email together', async () => {
    const app = buildApp();
    await makeUser({ code: 'SV001', email: 'an@example.com' });
    const guesses = Array.from({ length: 30 }, (_, i) =>
      login(app, i % 2 ? 'SV001' : 'an@example.com', `guess${i}`),
    );
    const statuses = (await Promise.all(guesses)).map((response) => response.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(20);
  });

  it('rejects non-string identifiers', async () => {
    const response = await login(buildApp(), { $ne: null });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION');
  });

  it('refuses a deactivated account', async () => {
    await makeUser({ code: 'SV001', active: false });
    const response = await login(buildApp(), 'SV001');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('keeps cookies away from scripts and marks them secure only over HTTPS', async () => {
    const app = buildApp();
    await makeUser({ code: 'SV001' });
    const plain = (await login(app, 'SV001')).headers['set-cookie'];
    expect(plain).toHaveLength(2);
    for (const cookie of plain) {
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).not.toMatch(/Secure/);
    }
    const secure = await login(app, 'SV001').set('X-Forwarded-Proto', 'https');
    for (const cookie of secure.headers['set-cookie']) expect(cookie).toMatch(/Secure/);
  });
});

describe('signed-in requests', () => {
  it('returns the current user and forgets them after logout', async () => {
    const agent = await loginAs(buildApp(), await makeUser({ code: 'SV001' }));
    expect((await agent.get('/api/auth/me')).body.user.code).toBe('SV001');
    await agent.post('/api/auth/logout');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('locks a deactivated account out immediately', async () => {
    const user = await makeUser();
    const agent = await loginAs(buildApp(), user);
    user.active = false;
    await user.save();
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('gives 403 when the role does not match', () => {
    const run = (middleware, req) => {
      let result;
      middleware(req, {}, (error) => (result = error));
      return result;
    };
    expect(run(requireRole('admin'), { user: { role: 'student' } })).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(run(requireRole('admin', 'lecturer'), { user: { role: 'lecturer' } })).toBeUndefined();
  });
});

describe('changing a password', () => {
  const change = (agent, currentPassword, newPassword) =>
    agent.post('/api/auth/change-password').send({ currentPassword, newPassword });

  it('needs the right current password and at least 6 characters', async () => {
    const agent = await loginAs(buildApp(), await makeUser());
    expect((await change(agent, 'nope', 'brandnew1')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change(agent, PASSWORD, '12345')).status).toBe(400);
    expect((await change(agent, PASSWORD, PASSWORD)).body.error.code).toBe('SAME_PASSWORD');
    expect((await change(agent, PASSWORD, 'brandnew1')).status).toBe(200);
  });

  it('ends every other login', async () => {
    const app = buildApp();
    const user = await makeUser({ code: 'SV001' });
    const [mine, other] = [await loginAs(app, user), await loginAs(app, user)];
    await change(mine, PASSWORD, 'brandnew1');
    expect((await mine.get('/api/auth/me')).status).toBe(200);
    expect((await other.get('/api/auth/me')).status).toBe(401);
    expect((await login(app, 'SV001')).status).toBe(401);
    expect((await login(app, 'SV001', 'brandnew1')).status).toBe(200);
  });

  it('is the only thing allowed while a new password is required', async () => {
    const agent = await loginAs(buildApp(), await makeUser({ mustChangePassword: true }));
    expect((await agent.get('/api/auth/me')).body.user.mustChangePassword).toBe(true);
    const blocked = await agent.get('/api/anything');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await change(agent, PASSWORD, 'brandnew1');
    expect((await agent.get('/api/anything')).status).toBe(404);
  });
});

it('answers unknown API routes and broken JSON as clean JSON errors', async () => {
  const app = buildApp();
  expect((await request(app).get('/api/nope')).status).toBe(401);
  const agent = await loginAs(app, await makeUser());
  const missing = await agent.get('/api/nope');
  expect(missing.status).toBe(404);
  expect(missing.body.error.code).toBe('NOT_FOUND');
  const broken = await request(app)
    .post('/api/auth/login')
    .set('Content-Type', 'application/json')
    .send('{oops');
  expect(broken.status).toBe(400);
  expect(broken.text).not.toMatch(/at .*\.js/);
});
