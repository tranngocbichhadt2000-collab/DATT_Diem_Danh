import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const attendanceSessionSchema = new mongoose.Schema({
  meeting: { type: ObjectId, ref: 'Meeting', required: true, unique: true },
  courseClass: { type: ObjectId, ref: 'CourseClass', required: true, index: true },
  status: { type: String, enum: ['open', 'closed'], required: true },
  secret: { type: String, required: true, select: false },
  openedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  lateAt: { type: Date, required: true },
  closedAt: Date,
  // Who was enrolled when it closed. Anyone here without a record was absent.
  roster: [{ type: ObjectId, ref: 'User' }],
  // Goes up with every change that can make sent notifications wrong. They are right again once
  // settledRevision catches up, so work cut short by a crash is found and finished.
  revision: { type: Number, default: 1 },
  settledRevision: { type: Number, default: 0 },
});

attendanceSessionSchema.index({ status: 1, expiresAt: 1 });

export const AttendanceSession = mongoose.model('AttendanceSession', attendanceSessionSchema);
