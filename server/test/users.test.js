import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp, loginAs, makeClass, makeUser, PASSWORD, useDatabase } from './helpers.js';

useDatabase();

let app, admin, agent;
beforeEach(async () => {
  app = buildApp();
  admin = await makeUser({ code: 'ADMIN', role: 'admin' });
  agent = await loginAs(app, admin);
});

const newUser = {
  code: 'sv010',
  fullName: 'Lê Quốc Bảo',
  email: 'Bao@Example.com',
  role: 'student',
  adminClass: 'CNTT1',
};
const login = (identifier, password) =>
  request(app).post('/api/auth/login').send({ identifier, password });

it('is closed to students and lecturers', async () => {
  for (const role of ['student', 'lecturer']) {
    const other = await loginAs(app, await makeUser({ role }));
    expect((await other.get('/api/users')).status).toBe(403);
    expect((await other.post('/api/users').send(newUser)).status).toBe(403);
  }
});

describe('listing', () => {
  it('finds Nguyễn by typing nguyen, and returns nothing for "("', async () => {
    await makeUser({ code: 'SV001', fullName: 'Nguyễn Đức Đạt' });
    await makeUser({ code: 'SV002', fullName: 'Trần Hà' });
    const found = await agent.get('/api/users').query({ search: 'nguyen duc' });
    expect(found.body.items.map((user) => user.code)).toEqual(['SV001']);
    expect(found.body.total).toBe(1);
    const none = await agent.get('/api/users').query({ search: '(' });
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ items: [], total: 0 });
  });

  it('leaves locked accounts out on request', async () => {
    await makeUser({ code: 'GV001', role: 'lecturer' });
    await makeUser({ code: 'GV002', role: 'lecturer', active: false });
    const codes = async (query) =>
      (await agent.get('/api/users').query(query)).body.items.map((user) => user.code);
    expect(await codes({ role: 'lecturer', active: 'true' })).toEqual(['GV001']);
    expect(await codes({ role: 'lecturer', active: 'false' })).toEqual(['GV002']);
    expect(await codes({ role: 'lecturer' })).toEqual(['GV001', 'GV002']);
    expect((await agent.get('/api/users').query({ active: 'maybe' })).status).toBe(400);
  });

  it('finds the students and lecturers of a semester', async () => {
    const [mine, other] = [await makeUser({ code: 'SV001' }), await makeUser({ code: 'SV002' })];
    const lecturer = await makeUser({ code: 'GV001', role: 'lecturer' });
    await makeClass({ semester: 'HK1', students: [mine.id], lecturer });
    await makeClass({ semester: 'HK2', students: [other.id] });
    const codes = async (query) =>
      (await agent.get('/api/users').query(query)).body.items.map((user) => user.code);
    expect(await codes({ semester: 'HK1' })).toEqual(['GV001', 'SV001']);
    expect(await codes({ semester: 'HK1', role: 'student' })).toEqual(['SV001']);
    expect(await codes({ semester: 'HK3' })).toEqual([]);
  });

  it('filters by role and pages in code order', async () => {
    for (const code of ['SV3', 'SV1', 'SV2']) await makeUser({ code });
    const page = await agent.get('/api/users').query({ role: 'student', page: 2, pageSize: 2 });
    expect(page.body.total).toBe(3);
    expect(page.body.items.map((user) => user.code)).toEqual(['SV3']);
    expect(JSON.stringify(page.body)).not.toContain('passwordHash');
    expect((await agent.get('/api/users').query({ pageSize: 1000 })).status).toBe(400);
  });
});

describe('creating and editing', () => {
  it('gives a new account a random first password that must be changed', async () => {
    const created = await agent.post('/api/users').send(newUser);
    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({ code: 'SV010', email: 'bao@example.com' });
    expect(created.body.initialPassword).toMatch(/^[A-Za-z2-9]{10}$/);
    const response = await login('SV010', created.body.initialPassword);
    expect(response.body.user.mustChangePassword).toBe(true);
  });

  it('reports a duplicate code or email as 409 with the field name', async () => {
    await makeUser({ code: 'SV010', email: 'x@example.com' });
    const code = await agent.post('/api/users').send(newUser);
    expect(code.status).toBe(409);
    expect(code.body.error.details[0].field).toBe('code');
    const email = await agent
      .post('/api/users')
      .send({ ...newUser, code: 'SV011', email: 'X@example.com' });
    expect(email.status).toBe(409);
    expect(email.body.error.details[0].field).toBe('email');
  });

  it('edits a person and keeps search in step', async () => {
    const user = await makeUser({ fullName: 'Tên Cũ' });
    const response = await agent.patch(`/api/users/${user.id}`).send({ fullName: 'Phạm Mới' });
    expect(response.body.user.fullName).toBe('Phạm Mới');
    expect((await agent.get('/api/users').query({ search: 'pham moi' })).body.total).toBe(1);
  });

  it('keeps every field an edit does not mention', async () => {
    const user = await makeUser({ adminClass: 'CNTT1' });
    const response = await agent.patch(`/api/users/${user.id}`).send({ active: false });
    expect(response.body.user).toMatchObject({ active: false, adminClass: 'CNTT1' });
    const cleared = await agent.patch(`/api/users/${user.id}`).send({ adminClass: '' });
    expect(cleared.body.user.adminClass).toBe('');
  });

  it('does not change the role of an account', async () => {
    const user = await makeUser();
    await agent.patch(`/api/users/${user.id}`).send({ role: 'admin' });
    expect((await agent.get('/api/users').query({ search: user.code })).body.items[0].role).toBe(
      'student',
    );
  });

  it('answers 404 for a malformed or unknown id', async () => {
    expect((await agent.patch('/api/users/nope').send({ fullName: 'A' })).status).toBe(404);
    expect(
      (await agent.patch('/api/users/6b2b29a824190554419c1e61').send({ fullName: 'A' })).status,
    ).toBe(404);
  });
});

describe('access', () => {
  it('does not let an admin reset their own password, which would lock them out', async () => {
    const response = await agent.post(`/api/users/${admin.id}/reset-password`);
    expect(response.status).toBe(409);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('does not let an admin deactivate their own account', async () => {
    const response = await agent.patch(`/api/users/${admin.id}`).send({ active: false });
    expect(response.status).toBe(409);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('has no route that deletes a user', async () => {
    const user = await makeUser();
    expect((await agent.delete(`/api/users/${user.id}`)).status).toBe(404);
  });

  it('ends logins after deactivation, and reactivation does not revive them', async () => {
    const user = await makeUser({ code: 'SV001' });
    const theirs = await loginAs(app, user);
    await agent.patch(`/api/users/${user.id}`).send({ active: false });
    expect((await theirs.get('/api/auth/me')).status).toBe(401);
    await agent.patch(`/api/users/${user.id}`).send({ active: true });
    expect((await theirs.get('/api/auth/me')).status).toBe(401);
    expect((await login('SV001', PASSWORD)).status).toBe(200);
  });

  it('resets a password, ends old logins and forces a new password', async () => {
    const user = await makeUser({ code: 'SV001' });
    const theirs = await loginAs(app, user);
    const { initialPassword } = (await agent.post(`/api/users/${user.id}/reset-password`)).body;
    expect((await theirs.get('/api/auth/me')).status).toBe(401);
    expect((await login('SV001', PASSWORD)).status).toBe(401);
    expect((await login('SV001', initialPassword)).body.user.mustChangePassword).toBe(true);
  });
});
