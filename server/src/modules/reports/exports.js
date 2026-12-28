import { writeWorkbook } from '../../lib/excel.js';
import { normalizeSearch } from '../../lib/text.js';
import { vnDateString, vnTimeString } from '../../lib/time.js';
import { classReport, overview } from './service.js';

const STATUS_LABELS = { present: 'Có mặt', late: 'Muộn', absent: 'Vắng', excused: 'Có phép' };
const LEVEL_LABELS = { ok: 'Bình thường', warning: 'Cảnh báo', exceeded: 'Vượt ngưỡng' };
const PERCENT = { numFmt: '0.0%' };

const slug = (text) => normalizeSearch(text).replace(/[^a-z0-9]+/g, '-');
const dayOf = (date) => vnDateString(date).split('-').reverse().join('/');

export async function exportClass(classId, user) {
  const report = await classReport(classId, user);
  const buffer = await writeWorkbook({
    sheetName: 'Chuyên cần',
    columns: [
      { key: 'code', header: 'Mã số', width: 12 },
      { key: 'fullName', header: 'Họ tên', width: 26 },
      { key: 'adminClass', header: 'Lớp', width: 14 },
      ...Object.entries(STATUS_LABELS).map(([key, header]) => ({ key, header, width: 10 })),
      { key: 'totalMeetings', header: 'Tổng số buổi', width: 14 },
      { key: 'absenceRate', header: 'Tỉ lệ vắng', width: 12, style: PERCENT },
      { key: 'level', header: 'Mức', width: 14 },
      ...report.byMeeting.map(({ meetingId, startAt, session }) => ({
        key: meetingId,
        header: `${dayOf(startAt)} ${vnTimeString(startAt)}${session?.status === 'open' ? ' (đang mở)' : ''}`,
      })),
    ],
    rows: report.students.map(({ student, statuses, level, ...counts }) => ({
      ...counts,
      ...student,
      totalMeetings: report.totalMeetings,
      level: LEVEL_LABELS[level],
      ...Object.fromEntries(
        report.byMeeting.map(({ meetingId, status, session }, i) => [
          meetingId,
          STATUS_LABELS[statuses[i]] ??
            (status === 'cancelled' ? 'Đã hủy' : session ? '' : 'Chưa điểm danh'),
        ]),
      ),
    })),
    notes: [
      'Danh sách gồm sinh viên đang có trong lớp. Sinh viên đã rời lớp không có trong file, nhưng kết quả cũ vẫn được giữ trong hệ thống.',
      'Tỉ lệ vắng = số buổi vắng / tổng số buổi của lớp, gồm cả buổi chưa diễn ra. Có phép không tính là vắng.',
    ],
  });
  return { fileName: `chuyen-can-${slug(report.class.code)}.xlsx`, buffer };
}

export async function exportOverview(semester) {
  const { byClass, atRisk } = await overview(semester);
  const buffer = await writeWorkbook({
    sheetName: 'Theo lớp',
    columns: [
      { key: 'code', header: 'Mã lớp' },
      { key: 'subject', header: 'Môn học', width: 30 },
      { key: 'lecturer', header: 'Giảng viên', width: 24 },
      { key: 'studentCount', header: 'Sĩ số', width: 10 },
      { key: 'takenMeetings', header: 'Buổi đã điểm danh' },
      { key: 'totalMeetings', header: 'Tổng số buổi', width: 14 },
      { key: 'attendanceRate', header: 'Tỉ lệ đi học', width: 14, style: PERCENT },
      { key: 'atRisk', header: 'Sinh viên có nguy cơ', width: 22 },
    ],
    rows: byClass.map((row) => ({
      ...row,
      code: row.class.code,
      subject: row.subject.name,
      lecturer: row.lecturer.fullName,
    })),
    more: [
      {
        sheetName: 'Sinh viên có nguy cơ',
        columns: [
          { key: 'code', header: 'Mã số', width: 12 },
          { key: 'fullName', header: 'Họ tên', width: 26 },
          { key: 'adminClass', header: 'Lớp', width: 14 },
          { key: 'classCode', header: 'Lớp học phần' },
          { key: 'subject', header: 'Môn học', width: 30 },
          { key: 'absent', header: 'Số buổi vắng', width: 14 },
          { key: 'absenceRate', header: 'Tỉ lệ vắng', width: 12, style: PERCENT },
          { key: 'level', header: 'Mức', width: 14 },
        ],
        rows: atRisk.map(({ student, class: courseClass, absent, absenceRate, level }) => ({
          ...student,
          classCode: courseClass.code,
          subject: courseClass.subjectName,
          absent,
          absenceRate,
          level: LEVEL_LABELS[level],
        })),
      },
    ],
  });
  return { fileName: `bao-cao-${slug(semester || 'tat-ca')}.xlsx`, buffer };
}
