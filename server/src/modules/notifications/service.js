import { notFound } from '../../lib/errors.js';
import { Notification } from '../../models/Notification.js';

const LIST_SIZE = 50;
const DUPLICATE_KEY = 11000;

// content: { type, title, body, link, meeting?, dedupeKey? }
export async function notify(userIds, content) {
  if (userIds.length === 0) return;
  try {
    await Notification.insertMany(
      userIds.map((user) => ({ ...content, user })),
      { ordered: false },
    );
  } catch (error) {
    const alreadySent = error.writeErrors?.every(({ code }) => code === DUPLICATE_KEY);
    if (!alreadySent) throw error;
  }
}

// day: the Vietnam date to open the student timetable at.
export async function notifySchedule({ _id, students, lecturer }, { day, ...content }) {
  const message = { ...content, type: 'schedule_changed' };
  await notify(students, {
    ...message,
    link: `/student/timetable${day ? `?date=${day}` : ''}`,
  });
  await notify([lecturer._id], { ...message, link: `/lecturer/classes/${_id}?tab=meetings` });
}

export async function listNotifications(user) {
  const [items, unread] = await Promise.all([
    Notification.find({ user: user._id }).sort({ _id: -1 }).limit(LIST_SIZE),
    Notification.countDocuments({ user: user._id, readAt: null }),
  ]);
  return {
    unread,
    items: items.map(({ id, type, title, body, link, createdAt, readAt }) => ({
      id,
      type,
      title,
      body,
      link,
      createdAt,
      read: Boolean(readAt),
    })),
  };
}

export async function markRead(id, user, now) {
  const found = await Notification.findOneAndUpdate({ _id: id, user: user._id }, { readAt: now });
  if (!found) throw notFound('Không tìm thấy thông báo');
}

export const markAllRead = (user, now) =>
  Notification.updateMany({ user: user._id, readAt: null }, { readAt: now });
