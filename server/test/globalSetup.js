import { MongoMemoryReplSet } from 'mongodb-memory-server';

// No socket file in /tmp: it can be left behind, and restricted environments refuse it.
const args = process.platform === 'win32' ? [] : ['--nounixsocket'];

export default async function setup({ provide }) {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, args } });
  provide('mongoUri', replSet.getUri());
  return () => replSet.stop();
}
