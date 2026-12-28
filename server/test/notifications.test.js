import { beforeEach, describe, expect, it } from 'vitest';
import { writeWorkbook } from '../src/lib/excel.js';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { Notification } from '../src/models/Notification.js';
import { notify } from '../src/modules/notifications/service.js';
import { syncThresholds } from '../src/modules/stats/service.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeUser,
  useDatabase,
} from './helpers.js';

useDatabase();

let app, admin, student, courseClass;
beforeEach(async () => {
  app = buildApp({ now: fakeClock('2026-12-10T08:00:00+07:00') });
  admin = await loginAs(app, await makeUser({ role: 'admin' }));
  student = await makeUser();
  courseClass = await makeClass({ code: 'A', students: [student.id] });
});

const note = { type: 'session_opened', title: 'T', body: 'B', link: '/student' };
const types = async (user = student) =>
  (await Notification.find({ user: user._id }).sort('_id')).map(({ type }) => type);
const meetingOn = (day) => makeMeeting(`2026-12-${day}T07:00:00+07:00`, { courseClass });

describe('notify', () => {
  it('sends a keyed notification once per person, even when sent twice at once', async () => {
    const other = await makeUser();
    await notify([student.id], { ...note, dedupeKey: 'k' });
    await Promise.all([
      notify([student.id, other.id], { ...note, dedupeKey: 'k' }),
      notify([student.id, other.id], { ...note, dedupeKey: 'k' }),
    ]);
    expect(await types()).toHaveLength(1);
    expect(await types(other)).toHaveLength(1);
    await notify([student.id], note);
    await notify([student.id], note);
    await notify([], note);
    expect(await types()).toHaveLength(3);
  });
});

describe('reading', () => {
  it('lists own notifications, newest first, and marks them read', async () => {
    const agent = await loginAs(app, student);
    await notify([student.id], { ...note, title: 'first' });
    await notify([student.id], { ...note, title: 'second' });
    await notify([student.id], { ...note, title: 'third' });
    await notify([(await makeUser()).id], note);
    const before = (await agent.get('/api/notifications')).body;
    expect(before.unread).toBe(3);
    expect(before.items.map(({ title }) => title)).toEqual(['third', 'second', 'first']);
    expect((await agent.post(`/api/notifications/${before.items[0].id}/read`)).status).toBe(204);
    expect((await agent.get('/api/notifications')).body.unread).toBe(2);
    expect((await agent.post('/api/notifications/read-all')).status).toBe(204);
    const after = (await agent.get('/api/notifications')).body;
    expect(after.unread).toBe(0);
    expect(after.items).toHaveLength(3);
  });

  it("does not let a user read or mark another user's notification", async () => {
    await notify([student.id], note);
    const { id } = await Notification.findOne();
    const response = await admin.post(`/api/notifications/${id}/read`);
    expect(response.status).toBe(404);
    expect((await Notification.findById(id)).readAt).toBeUndefined();
    expect((await admin.get('/api/notifications')).body.items).toEqual([]);
  });
});

describe('absence thresholds', () => {
  // Ten meetings with a limit of 20%: one absence warns, three exceed it.
  const tenMeetings = async (absences) => {
    const meetings = [];
    for (let day = 10; day < 20; day += 1) meetings.push(await meetingOn(day));
    for (const meeting of meetings.slice(0, absences)) await makeHistory(meeting, [student]);
    return meetings;
  };

  it('sends each level once while it stays true', async () => {
    const meetings = await tenMeetings(1);
    await syncThresholds(courseClass.id);
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual(['absence_warning']);
    await makeHistory(meetings[1], [student]);
    await makeHistory(meetings[2], [student]);
    await syncThresholds(courseClass.id);
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual(['absence_warning', 'absence_exceeded']);
  });

  it('removes a warning that is no longer true and sends it again when it returns', async () => {
    const [meeting] = await tenMeetings(1);
    await syncThresholds(courseClass.id);
    const [record] = await AttendanceRecord.create([
      { meeting, courseClass, student, status: 'excused', method: 'manual' },
    ]);
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual([]);
    await record.deleteOne();
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual(['absence_warning']);
  });

  it('recalculates when a meeting is cancelled, added or restored, or the limit changes', async () => {
    const meetings = await tenMeetings(2);
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual(['absence_warning']);
    const thresholds = async () =>
      (await types()).filter((type) => type.startsWith('absence_')).join();
    const path = `/api/meetings/${meetings[9].id}`;
    await admin.patch(path).send({ status: 'cancelled' });
    expect(await thresholds()).toBe('absence_warning,absence_exceeded');
    await admin.patch(path).send({ status: 'scheduled' });
    expect(await thresholds()).toBe('absence_warning');
    await admin.patch(`/api/classes/${courseClass.id}`).send({ absenceLimitPercent: 50 });
    expect(await thresholds()).toBe('');
    await admin.patch(`/api/classes/${courseClass.id}`).send({ absenceLimitPercent: 10 });
    expect(await thresholds()).toBe('absence_exceeded');
  });
});

describe('schedule changes', () => {
  const HEADERS = [
    'Mã lớp học phần',
    'Thứ',
    'Giờ bắt đầu',
    'Giờ kết thúc',
    'Phòng',
    'Ngày bắt đầu',
    'Ngày kết thúc',
  ];
  const importFile = async (room) => {
    const buffer = await writeWorkbook({
      sheetName: 'TKB',
      columns: HEADERS.map((header) => ({ key: header, header })),
      rows: [
        Object.fromEntries(
          ['A', 2, '07:00', '09:00', room, '14/12/2026', '31/12/2026'].map((value, i) => [
            HEADERS[i],
            value,
          ]),
        ),
      ],
    });
    return admin.post('/api/timetable/confirm').attach('file', buffer, 'tkb.xlsx');
  };

  it('tells enrolled students when a meeting is added, moved or cancelled', async () => {
    const { body } = await admin.post('/api/meetings').send({
      classId: courseClass.id,
      startAt: '2026-12-15T07:00:00+07:00',
      endAt: '2026-12-15T09:00:00+07:00',
      room: 'A1',
    });
    const path = `/api/meetings/${body.meeting.id}`;
    await admin.patch(path).send({ room: 'B2' });
    await admin.patch(path).send({ room: 'B2' });
    await admin.patch(path).send({ status: 'cancelled' });
    const sent = await Notification.find({ user: student._id }).sort('_id');
    expect(sent.map(({ type }) => type)).toEqual(Array(3).fill('schedule_changed'));
    expect(sent[1].body).toContain('B2');
    expect(sent[2].title).toContain('hủy');
    const told = await Notification.find({ user: courseClass.lecturer });
    expect(told.map(({ link }) => link)).toEqual(
      Array(3).fill(`/lecturer/classes/${courseClass.id}?tab=meetings`),
    );
    expect(await Notification.countDocuments()).toBe(6);
  });

  it('tells students once per class when an import changes their schedule', async () => {
    await importFile('A1');
    expect(await types()).toEqual(['schedule_changed']);
    await importFile('A1');
    expect(await types()).toHaveLength(1);
    await importFile('A2');
    expect(await types()).toHaveLength(2);
  });

  it('recalculates warnings when an import changes the number of meetings', async () => {
    await makeHistory(await meetingOn('01'), [student]);
    await syncThresholds(courseClass.id);
    expect(await types()).toEqual(['absence_exceeded']);
    await importFile('A1'); // now 4 meetings, still 25%
    expect(await types()).toContain('absence_exceeded');
    await admin.patch(`/api/classes/${courseClass.id}`).send({ absenceLimitPercent: 30 });
    expect(await types()).toContain('absence_warning');
    expect(await types()).not.toContain('absence_exceeded');
  });
});
