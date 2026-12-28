import mongoose from 'mongoose';
import { expect, inject, it } from 'vitest';
import { inspectDatabase, isLocalHosts, seedDecision } from '../src/seed/guard.js';

const demo = { dbName: 'attendance_demo', isLocal: true, isEmpty: false, hasDemoMarker: true };

it('refuses any database not named attendance_demo', () => {
  for (const dbName of ['attendance_dev', 'attendance', 'other_project', 'test', '']) {
    expect(seedDecision({ ...demo, dbName })).toBe('refuse');
    expect(seedDecision({ ...demo, dbName, isEmpty: true })).toBe('refuse');
  }
});

it('fills an empty attendance_demo, local or remote', () => {
  const empty = { ...demo, isEmpty: true, hasDemoMarker: false };
  expect(seedDecision(empty)).toBe('fill');
  expect(seedDecision({ ...empty, isLocal: false })).toBe('fill');
});

it('wipes only a local attendance_demo that carries the marker', () => {
  expect(seedDecision(demo)).toBe('wipe');
});

it('refuses data without the marker and any remote database with data', () => {
  expect(seedDecision({ ...demo, hasDemoMarker: false })).toBe('refuse');
  expect(seedDecision({ ...demo, isLocal: false })).toBe('refuse');
});

it('treats a server as local only when every host is this machine', () => {
  expect(isLocalHosts(['localhost', '127.0.0.1', '::1'])).toBe(true);
  expect(isLocalHosts(['localhost', 'db.example.com'])).toBe(false);
  expect(isLocalHosts([])).toBe(false);
});

it('looks at a database without creating anything in it', async () => {
  const uri = inject('mongoUri').replace('/?', '/other_project?');
  const client = await mongoose.mongo.MongoClient.connect(uri);
  await client.db().collection('users').insertOne({ name: 'not ours' });
  expect(await inspectDatabase(uri)).toEqual({
    dbName: 'other_project',
    isLocal: true,
    isEmpty: false,
    hasDemoMarker: false,
  });
  const names = (await client.db().listCollections().toArray()).map(({ name }) => name);
  expect(names).toEqual(['users']);
  expect(await client.db().collection('users').indexes()).toHaveLength(1);
  await client.close();
});

it('recognises an empty database', async () => {
  const uri = inject('mongoUri').replace('/?', '/attendance_demo?');
  expect(await inspectDatabase(uri)).toMatchObject({ isEmpty: true, hasDemoMarker: false });
});
