import mongoose from 'mongoose';

const NOTIFICATION_TYPES = [
  'session_opened',
  'marked_absent',
  'record_edited',
  'absence_warning',
  'absence_exceeded',
  'schedule_changed',
];

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  title: { type: String, required: true },
  body: { type: String, required: true },
  link: { type: String, required: true },
  meeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting' },
  // Sending the same key to the same person twice does nothing, so sending can be repeated.
  dedupeKey: String,
  createdAt: { type: Date, default: Date.now },
  readAt: Date,
});

notificationSchema.index({ user: 1, _id: -1 });
notificationSchema.index({ meeting: 1 });
notificationSchema.index({ dedupeKey: 1 });
notificationSchema.index(
  { user: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);

export const Notification = mongoose.model('Notification', notificationSchema);
