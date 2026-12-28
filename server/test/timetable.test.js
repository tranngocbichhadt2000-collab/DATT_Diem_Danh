import { zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writeWorkbook } from '../src/lib/excel.js';
import { Meeting } from '../src/models/Meeting.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeMeeting,
  makeSession,
  makeUser,
  useDatabase,
} from './helpers.js';

useDatabase();

// Friday, before the timetable below starts on Monday 2027-01-04.
let now, app, admin;
beforeEach(async () => {
  vi.restoreAllMocks();
  now = fakeClock('2027-01-01T08:00:00+07:00');
  app = buildApp({ now });
  admin = await loginAs(app, await makeUser({ role: 'admin' }));
});

const HEADERS = [
  'Mã lớp học phần',
  'Thứ',
  'Giờ bắt đầu',
  'Giờ kết thúc',
  'Phòng',
  'Ngày bắt đầu',
  'Ngày kết thúc',
];
const columns = HEADERS.map((header) => ({ key: header, header }));
const row = (
  code,
  {
    day = 2,
    start = '07:00',
    end = '09:00',
    room = 'A1',
    from = '04/01/2027',
    to = '31/01/2027',
  } = {},
) =>
  Object.fromEntries(
    [code, day, start, end, room, from, to].map((value, i) => [HEADERS[i], value]),
  );
const file = (...rows) => writeWorkbook({ sheetName: 'TKB', columns, rows });
const send = (step, buffer, agent = admin) =>
  agent.post(`/api/timetable/${step}`).attach('file', buffer, 'tkb.xlsx');
const starts = async (filter = {}) =>
  (await Meeting.find(filter).sort('startAt')).map(({ startAt }) => startAt.toISOString());

describe('a first import', () => {
  it('previews without saving, then creates one meeting per week', async () => {
    const courseClass = await makeClass({ code: 'INT 01' });
    const buffer = await file(row('int 01'));
    const preview = await send('preview', buffer);
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ canConfirm: true, toCreate: 4, toReplace: 0, kept: [] });
    expect(await Meeting.countDocuments()).toBe(0);
    expect((await send('confirm', buffer)).body).toMatchObject({ created: 4, replaced: 0 });
    expect(await starts({ courseClass: courseClass.id })).toEqual([
      '2027-01-04T00:00:00.000Z',
      '2027-01-11T00:00:00.000Z',
      '2027-01-18T00:00:00.000Z',
      '2027-01-25T00:00:00.000Z',
    ]);
    const [meeting] = await Meeting.find();
    expect(meeting).toMatchObject({
      source: 'import',
      room: 'A1',
      originalStartAt: meeting.startAt,
    });
  });

  it('includes past weeks when the class has no meetings yet', async () => {
    await makeClass({ code: 'A' });
    now.set('2027-01-12T08:00:00+07:00');
    expect((await send('confirm', await file(row('A')))).body.created).toBe(4);
  });

  it('serves a template that the import itself can read', async () => {
    const template = await admin
      .get('/api/timetable/template')
      .buffer()
      .parse((res, done) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(template.headers['content-type']).toContain('spreadsheetml');
    const response = await send('preview', template.body);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('IMPORT_EMPTY');
  });
});

describe('bad files', () => {
  it('lists every bad row with its row number and refuses to confirm', async () => {
    const lecturer = await makeUser({ role: 'lecturer' });
    await makeClass({ code: 'A', lecturer });
    await makeClass({ code: 'B', lecturer });
    await makeClass({ code: 'C' });
    await makeMeeting('2027-01-06T07:00:00+07:00', { room: 'Z9' });
    const buffer = await file(
      row('NOPE'),
      row('A', { start: '09:00', end: '09:00' }),
      row('A'),
      row('B', { start: '08:00', end: '10:00', room: 'A2' }),
      row('C', { day: 4, room: 'z9' }),
      row('C', { day: 5, from: '05/01/2027', to: '06/01/2027' }),
      row('C', { day: 6, room: 'OK' }),
    );
    const { body } = await send('preview', buffer);
    expect(body.canConfirm).toBe(false);
    expect(body.rows[2].errors).toHaveLength(1); // a clash every week is reported once
    const errors = Object.fromEntries(body.rows.map((r) => [r.rowNumber, r.errors.join(' | ')]));
    expect(errors[2]).toContain('NOPE');
    expect(errors[3]).toContain('Giờ kết thúc');
    expect(errors[4]).toContain('Trùng lịch giảng viên');
    expect(errors[5]).toContain('Trùng lịch giảng viên');
    expect(errors[6]).toContain('Trùng phòng');
    expect(errors[7]).toContain('Không có buổi nào');
    expect(errors[8]).toBe('');
    const confirm = await send('confirm', buffer);
    expect(confirm.status).toBe(409);
    expect(confirm.body.error.details.rows).toHaveLength(7);
    expect(await Meeting.countDocuments()).toBe(1);
  });

  it('rejects a non-xlsx file, a missing file and one over 5 MB', async () => {
    expect((await send('preview', Buffer.from('not a workbook'))).status).toBe(400);
    expect((await admin.post('/api/timetable/preview')).status).toBe(400);
    expect((await send('preview', Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it('rejects a small file that expands past 50 MB, too many rows, and a 10-year range', async () => {
    const bomb = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(51 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    // The same file claiming to hold 100 bytes: both size fields are overwritten.
    const liar = Buffer.from(bomb);
    const size = Buffer.alloc(4);
    size.writeUInt32LE(51 * 1024 * 1024);
    const small = Buffer.alloc(4);
    small.writeUInt32LE(100);
    for (let at = liar.indexOf(size); at !== -1; at = liar.indexOf(size, at + 4)) {
      small.copy(liar, at);
    }
    const responses = [
      await send('preview', Buffer.from(bomb)),
      await send('preview', liar),
      await send('preview', await file(...Array.from({ length: 1001 }, () => row('A')))),
    ];
    for (const { status, body } of responses) {
      expect(status).toBe(400);
      expect(body.error.code).toBe('IMPORT_TOO_LARGE');
    }
    await makeClass({ code: 'A' });
    const { body } = await send('preview', await file(row('A', { to: '04/01/2037' })));
    expect(body.rows[0].errors.join()).toContain('200 ngày');
  });

  it('is for admins only', async () => {
    const lecturer = await loginAs(app, await makeUser({ role: 'lecturer' }));
    expect((await send('preview', await file(row('A')), lecturer)).status).toBe(403);
  });
});

describe('importing again', () => {
  const first = async (code = 'A') => {
    const courseClass = await makeClass({ code });
    await send('confirm', await file(row(code)));
    return { courseClass, meetings: await Meeting.find({ courseClass }).sort('startAt') };
  };

  it('leaves the same meetings when the same file comes twice', async () => {
    await first();
    const before = await starts();
    const again = await send('confirm', await file(row('A')));
    expect(again.body).toMatchObject({ created: 4, replaced: 4 });
    expect(await starts()).toEqual(before);
  });

  it('keeps past, attended, cancelled and hand-edited meetings', async () => {
    const { meetings } = await first();
    now.set('2027-01-05T08:00:00+07:00');
    await makeSession(meetings[1]);
    await admin.patch(`/api/meetings/${meetings[2].id}`).send({ status: 'cancelled' });
    await admin
      .patch(`/api/meetings/${meetings[3].id}`)
      .send({ startAt: '2027-01-26T07:00:00+07:00', endAt: '2027-01-26T09:00:00+07:00' });
    const buffer = await file(row('A', { room: 'NEW', to: '07/02/2027' }));
    const preview = await send('preview', buffer);
    expect(preview.body).toMatchObject({ canConfirm: true, toCreate: 1, toReplace: 0 });
    expect(preview.body.kept.map(({ reason }) => reason)).toEqual([
      'past',
      'attended',
      'cancelled',
      'edited',
    ]);
    await send('confirm', buffer);
    // The moved meeting stays on the 26th and its old slot on the 25th is not filled again.
    expect((await starts()).map((start) => start.slice(0, 10))).toEqual([
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
      '2027-01-26',
      '2027-02-01',
    ]);
    expect(await Meeting.countDocuments({ status: 'cancelled' })).toBe(1);
  });

  it('refuses a file that would leave a class with no upcoming meetings', async () => {
    const { meetings } = await first();
    now.set('2027-01-12T08:00:00+07:00');
    const outdated = await file(
      row('A', { to: '11/01/2027' }),
      row('A', { day: 4, to: '10/01/2027' }),
    );
    const { body } = await send('preview', outdated);
    expect(body.canConfirm).toBe(false);
    expect(body.rows.map(({ errors }) => errors.join())).toEqual([
      expect.stringContaining('mất cả 2 buổi sắp tới'),
      expect.stringContaining('mất cả 2 buổi sắp tới'),
    ]);
    expect((await send('confirm', outdated)).status).toBe(409);
    expect(await starts()).toEqual(meetings.map(({ startAt }) => startAt.toISOString()));
    // One row reaching into the future is enough, also when another row of the class is over.
    const mixed = await file(
      row('A', { to: '11/01/2027' }),
      row('A', { day: 4, to: '20/01/2027' }),
    );
    expect((await send('preview', mixed)).body.canConfirm).toBe(true);
  });

  it('says for each class how many upcoming meetings come and go', async () => {
    await first('A');
    await makeClass({ code: 'B' });
    const { body } = await send(
      'preview',
      await file(row('A', { to: '15/01/2027' }), row('B', { room: 'B1' })),
    );
    expect(body.classes).toEqual([
      { code: 'A', toCreate: 2, toReplace: 4 },
      { code: 'B', toCreate: 4, toReplace: 0 },
    ]);
  });

  it('touches only classes named in the file', async () => {
    await first('A');
    const { courseClass } = await first('B');
    expect(courseClass.code).toBe('B');
    expect(await Meeting.countDocuments({ courseClass })).toBe(0); // clashes with A over room A1
    await send('confirm', await file(row('B', { room: 'B1' })));
    expect(await Meeting.countDocuments()).toBe(8);
  });

  it('keeps the old timetable intact when writing fails half way', async () => {
    const { meetings } = await first();
    vi.spyOn(Meeting, 'insertMany').mockRejectedValueOnce(new Error('disk full'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const response = await send('confirm', await file(row('A', { room: 'NEW' })));
    expect(response.status).toBe(500);
    const after = await Meeting.find().sort('startAt');
    expect(after.map(({ id }) => id)).toEqual(meetings.map(({ id }) => id));
  });

  it('lets only one of two clashing imports confirmed at once succeed', async () => {
    await makeClass({ code: 'A' });
    await makeClass({ code: 'B' });
    const responses = await Promise.all([
      send('confirm', await file(row('A'))),
      send('confirm', await file(row('B'))),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await Meeting.countDocuments()).toBe(4);
  });
});
