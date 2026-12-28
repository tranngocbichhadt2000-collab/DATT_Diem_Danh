import mongoose from 'mongoose';
import { Lock } from './models/Lock.js';

export function assertReplicaSet(hello) {
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    throw new Error(
      'MongoDB must run as a replica set. Use "npm run db" (Docker) or MongoDB Atlas, not a standalone install.',
    );
  }
}

export const ensureLocks = () => Lock.updateOne({ _id: 'timetable' }, {}, { upsert: true });

export async function connectDb(uri) {
  mongoose.set('strictQuery', 'throw');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  assertReplicaSet(await mongoose.connection.db.admin().command({ hello: 1 }));
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await ensureLocks();
}

// The function may run more than once: MongoDB retries it when two transactions collide.
export async function withTransaction(fn) {
  const dbSession = await mongoose.startSession();
  try {
    return await dbSession.withTransaction(() => fn(dbSession));
  } finally {
    await dbSession.endSession();
  }
}

export async function lockTimetable(dbSession) {
  await Lock.updateOne({ _id: 'timetable' }, { $inc: { count: 1 } }, { session: dbSession });
}
