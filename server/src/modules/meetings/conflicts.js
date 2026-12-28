import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { vnDateString, vnTimeString } from '../../lib/time.js';

const roomKey = (room) => `room:${room.trim().toLowerCase()}`;

async function meetingsAround(candidates, ignoreMeetingIds, dbSession) {
  const starts = candidates.map(({ startAt }) => startAt.getTime());
  const ends = candidates.map(({ endAt }) => endAt.getTime());
  const meetings = await Meeting.find({
    status: 'scheduled',
    _id: { $nin: ignoreMeetingIds },
    startAt: { $lt: new Date(ends.reduce((a, b) => Math.max(a, b))) },
    endAt: { $gt: new Date(starts.reduce((a, b) => Math.min(a, b))) },
  })
    .session(dbSession)
    .lean();
  const classes = await CourseClass.find({ _id: { $in: meetings.map((m) => m.courseClass) } })
    .select('code lecturer')
    .session(dbSession)
    .lean();
  const byId = new Map(classes.map((courseClass) => [String(courseClass._id), courseClass]));
  return meetings.map((meeting) => {
    const { code, lecturer } = byId.get(String(meeting.courseClass));
    return { ...meeting, classCode: code, lecturer };
  });
}

// candidates: [{ startAt, endAt, room, lecturer, classCode }]. Finds every overlap in a room or for
// a lecturer, against the database and among the candidates themselves. Touching times are fine.
export async function findConflicts(candidates, { ignoreMeetingIds = [], dbSession = null } = {}) {
  if (candidates.length === 0) return [];
  const existing = await meetingsAround(candidates, ignoreMeetingIds, dbSession);
  const groups = Map.groupBy(
    [...existing, ...candidates.map((candidate, index) => ({ ...candidate, index }))].flatMap(
      (item) => [
        { type: 'room', key: roomKey(item.room), item },
        { type: 'lecturer', key: `lecturer:${item.lecturer}`, item },
      ],
    ),
    ({ key }) => key,
  );

  const conflicts = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.item.startAt - b.item.startAt);
    group.forEach(({ type, item }, position) => {
      for (const { item: later } of group.slice(position + 1)) {
        if (later.startAt >= item.endAt) break;
        if (item.index !== undefined) conflicts.push({ index: item.index, type, with: later });
        if (later.index !== undefined) conflicts.push({ index: later.index, type, with: item });
      }
    });
  }
  return conflicts;
}

export function describeConflict({ type, with: other }) {
  const what = type === 'room' ? `Trùng phòng ${other.room}` : 'Trùng lịch giảng viên';
  const time = `${vnTimeString(other.startAt)}–${vnTimeString(other.endAt)}`;
  const day = vnDateString(other.startAt).split('-').reverse().join('/');
  return `${what} với lớp ${other.classCode} (${time} ngày ${day})`;
}
