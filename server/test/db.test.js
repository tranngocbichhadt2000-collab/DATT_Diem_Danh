import { expect, it } from 'vitest';
import { assertReplicaSet, lockTimetable, withTransaction } from '../src/db.js';
import { User } from '../src/models/User.js';
import { makeUser, useDatabase } from './helpers.js';

useDatabase();

it('rolls back every write when a transaction fails', async () => {
  const user = await makeUser({ fullName: 'Before' });
  await expect(
    withTransaction(async (dbSession) => {
      await User.updateOne({ _id: user.id }, { fullName: 'After' }, { session: dbSession });
      throw new Error('stop');
    }),
  ).rejects.toThrow('stop');
  expect((await User.findById(user.id)).fullName).toBe('Before');
});

it('runs work behind the timetable lock one at a time', async () => {
  // Each transaction adds a different document, so only the lock can make them collide.
  const addIfFirst = (code) =>
    withTransaction(async (dbSession) => {
      await lockTimetable(dbSession);
      if (await User.countDocuments({}).session(dbSession)) return false;
      const user = {
        code,
        fullName: code,
        email: `${code}@x.vn`,
        role: 'student',
        passwordHash: 'x',
      };
      await User.create([user], { session: dbSession });
      return true;
    });
  const results = await Promise.all(['A', 'B', 'C', 'D'].map(addIfFirst));
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await User.countDocuments()).toBe(1);
});

it('refuses to run on a standalone MongoDB', () => {
  expect(() => assertReplicaSet({ isWritablePrimary: true })).toThrow(/replica set/);
  expect(() => assertReplicaSet({ setName: 'rs0' })).not.toThrow();
});
