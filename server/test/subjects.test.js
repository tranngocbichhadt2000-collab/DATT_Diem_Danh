import { beforeEach, expect, it } from 'vitest';
import { buildApp, loginAs, makeClass, makeSubject, makeUser, useDatabase } from './helpers.js';

useDatabase();

let app, agent;
beforeEach(async () => {
  app = buildApp();
  agent = await loginAs(app, await makeUser({ role: 'admin' }));
});

it('creates, finds, edits and deletes a subject', async () => {
  const created = await agent
    .post('/api/subjects')
    .send({ code: 'int2211', name: 'Cơ sở dữ liệu', credits: 3 });
  expect(created.status).toBe(201);
  const { id } = created.body.subject;
  expect(created.body.subject.code).toBe('INT2211');
  expect((await agent.get('/api/subjects').query({ search: 'co so' })).body.total).toBe(1);
  await agent.patch(`/api/subjects/${id}`).send({ name: 'Hệ quản trị', credits: 4 });
  expect(
    (await agent.get('/api/subjects').query({ search: 'he quan' })).body.items[0].credits,
  ).toBe(4);
  expect((await agent.delete(`/api/subjects/${id}`)).status).toBe(204);
  expect((await agent.get('/api/subjects')).body.total).toBe(0);
});

it('rejects a repeated code and impossible credits', async () => {
  await makeSubject({ code: 'INT1' });
  const body = { code: 'int1', name: 'A', credits: 3 };
  expect((await agent.post('/api/subjects').send(body)).status).toBe(409);
  expect((await agent.post('/api/subjects').send({ ...body, code: 'B', credits: 0 })).status).toBe(
    400,
  );
});

it('refuses to delete a subject used by a class', async () => {
  const subject = await makeSubject();
  await makeClass({ subject });
  const response = await agent.delete(`/api/subjects/${subject.id}`);
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('IN_USE');
});

it('never leaves a class without its subject when both change at once', async () => {
  const lecturer = await makeUser({ role: 'lecturer' });
  const other = await makeClass();
  for (let round = 0; round < 8; round += 1) {
    const [created, edited] = [await makeSubject(), await makeSubject()];
    const body = { code: `R${round}`, subjectId: created.id, lecturerId: lecturer.id };
    const results = await Promise.all([
      agent.post('/api/classes').send({ ...body, semester: 'HK1' }),
      agent.delete(`/api/subjects/${created.id}`),
      agent.patch(`/api/classes/${other.id}`).send({ subjectId: edited.id }),
      agent.delete(`/api/subjects/${edited.id}`),
    ]);
    const outcomes = results.map(({ status }) => status);
    expect([
      [201, 409],
      [400, 204],
    ]).toContainEqual(outcomes.slice(0, 2));
    expect([
      [200, 409],
      [400, 204],
    ]).toContainEqual(outcomes.slice(2));
  }
  expect((await agent.get('/api/classes')).status).toBe(200);
  expect((await agent.get('/api/reports/overview')).status).toBe(200);
});

it('is closed to other roles', async () => {
  const student = await loginAs(app, await makeUser());
  expect((await student.get('/api/subjects')).status).toBe(403);
});
