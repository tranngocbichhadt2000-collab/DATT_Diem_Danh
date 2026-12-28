import mongoose from 'mongoose';
import { DemoMarker } from '../models/DemoMarker.js';
import { Lock } from '../models/Lock.js';

export const DEMO_DB = 'attendance_demo';
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]'];

export const isLocalHosts = (hosts) =>
  hosts.length > 0 && hosts.every((host) => LOCAL_HOSTS.includes(host));

// Seeding replaces data, so it only ever touches a demo database it can recognise.
export function seedDecision({ dbName, isLocal, isEmpty, hasDemoMarker }) {
  if (dbName !== DEMO_DB) return 'refuse';
  if (isEmpty) return 'fill';
  return isLocal && hasDemoMarker ? 'wipe' : 'refuse';
}

// Reads through a plain client: a Mongoose connection would create collections and indexes, even
// in a database that then turns out to belong to another project.
export async function inspectDatabase(uri) {
  const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    const db = client.db();
    let isEmpty = true;
    for (const { name } of await db.listCollections().toArray()) {
      if (name === Lock.collection.name) continue;
      if (await db.collection(name).findOne()) isEmpty = false;
    }
    return {
      dbName: db.databaseName,
      isLocal: isLocalHosts(client.options.hosts.map(({ host }) => host)),
      isEmpty,
      hasDemoMarker: Boolean(await db.collection(DemoMarker.collection.name).findOne()),
    };
  } finally {
    await client.close();
  }
}
