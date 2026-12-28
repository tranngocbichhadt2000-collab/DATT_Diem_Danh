import mongoose from 'mongoose';
import { loadConfig } from '../config.js';
import { connectDb, ensureLocks } from '../db.js';
import { DemoMarker } from '../models/DemoMarker.js';
import { Lock } from '../models/Lock.js';
import { DEMO_PASSWORD, seedAll } from './data.js';
import { DEMO_DB, inspectDatabase, seedDecision } from './guard.js';

const appModels = () => Object.values(mongoose.models).filter((model) => model !== Lock);

try {
  const { mongoUri } = loadConfig();
  const database = await inspectDatabase(mongoUri);
  const decision = seedDecision(database);
  if (decision === 'refuse') {
    throw new Error(
      `Không nạp dữ liệu mẫu vào "${database.dbName}". Lệnh này chỉ dùng cho database "${DEMO_DB}" đang trống, hoặc do chính nó tạo trên máy này.`,
    );
  }
  await connectDb(mongoUri);
  // The marker goes last on wipe and first on fill, so an interrupted run can be repeated.
  if (decision === 'wipe') {
    for (const model of appModels()) if (model !== DemoMarker) await model.deleteMany({});
  } else {
    await DemoMarker.create({ createdAt: new Date() });
  }
  await ensureLocks();
  await seedAll({ now: new Date() });
  console.log(`Đã nạp dữ liệu mẫu. Mật khẩu của mọi tài khoản demo: ${DEMO_PASSWORD}`);
  console.log('  Admin:      ADMIN\n  Giảng viên: GV001\n  Sinh viên:  SV001');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
