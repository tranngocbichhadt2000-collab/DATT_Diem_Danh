import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
export const STATUSES = ['present', 'late', 'absent', 'excused'];

const attendanceRecordSchema = new mongoose.Schema({
  meeting: { type: ObjectId, ref: 'Meeting', required: true },
  courseClass: { type: ObjectId, ref: 'CourseClass', required: true, index: true },
  student: { type: ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: STATUSES, required: true },
  method: { type: String, enum: ['qr', 'code', 'manual'], required: true },
  checkedAt: Date,
  deviceId: String,
  note: { type: String, trim: true, default: '' },
  version: { type: Number, default: 1 },
  history: [
    {
      _id: false,
      by: { type: ObjectId, ref: 'User', required: true },
      at: { type: Date, required: true },
      from: String,
      to: { type: String, required: true },
      note: String,
    },
  ],
});

attendanceRecordSchema.index({ meeting: 1, student: 1 }, { unique: true });
attendanceRecordSchema.index(
  { meeting: 1, deviceId: 1 },
  { unique: true, partialFilterExpression: { deviceId: { $type: 'string' } } },
);

export const AttendanceRecord = mongoose.model('AttendanceRecord', attendanceRecordSchema);
