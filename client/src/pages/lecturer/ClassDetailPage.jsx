import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AttendanceStrip, StripLegend } from '../../components/AttendanceStrip.jsx';
import { Person } from '../../components/Avatar.jsx';
import { LevelBadge } from '../../components/Badges.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { ExportLink } from '../../components/ExportLink.jsx';
import { OpenSessionNote } from '../../components/OpenSessionNote.jsx';
import { Card, PageHeader, StatRow } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { api } from '../../lib/api.js';
import {
  formatDate,
  formatPercent,
  formatTimeRange,
  STATUS_LABELS,
  weekdayLabel,
} from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import { MeetingActions, OpenSessionDialog } from './MeetingActions.jsx';

const TABS = { students: 'Sinh viên', meetings: 'Buổi học' };

// Also the class report of the admin.
export function ClassDetailPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ['/reports', 'class', id],
    queryFn: () => api.get(`/reports/classes/${id}`),
  });
  return <QueryView query={query}>{(report) => <Detail report={report} />}</QueryView>;
}

function Detail({ report }) {
  const { class: courseClass, byMeeting, students, totalMeetings } = report;
  const [params] = useSearchParams();
  const tab = params.get('tab') === 'meetings' ? 'meetings' : 'students';
  const taken = byMeeting.filter(({ session }) => session?.status === 'closed').length;
  const atRisk = students.filter(({ level }) => level !== 'ok').length;
  return (
    <>
      <PageHeader
        title={courseClass.subject.name}
        note={`${courseClass.code} · ${courseClass.semester}`}
      >
        <ExportLink path={`/reports/classes/${courseClass.id}/export`} />
      </PageHeader>
      <div className="mb-4 empty:hidden">
        <OpenSessionNote meetings={byMeeting} />
      </div>
      <StatRow
        items={[
          { label: 'Sinh viên', value: students.length },
          { label: 'Buổi đã điểm danh', value: `${taken}/${totalMeetings}` },
          { label: 'Có nguy cơ', value: atRisk },
          { label: 'Ngưỡng vắng', value: `${courseClass.absenceLimitPercent}%` },
        ]}
      />
      <nav aria-label="Nội dung lớp" className="mt-5 mb-3 flex gap-1">
        {Object.entries(TABS).map(([key, label]) => (
          <Link
            key={key}
            to={`?tab=${key}`}
            replace
            aria-current={tab === key ? 'page' : undefined}
            className="inline-flex min-h-11 items-center rounded-lg px-4 font-medium text-muted hover:bg-line/50 aria-[current=page]:bg-line/80 aria-[current=page]:text-ink"
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'students' ? (
        <Students students={students} byMeeting={byMeeting} />
      ) : (
        <Meetings byMeeting={byMeeting} />
      )}
    </>
  );
}

function Students({ students, byMeeting }) {
  // A cancelled meeting counts for nobody.
  const held = byMeeting
    .map((meeting, index) => ({ ...meeting, index }))
    .filter(({ status }) => status !== 'cancelled');
  const columns = [
    {
      key: 'student',
      header: 'Sinh viên',
      className: 'whitespace-nowrap',
      phone: 'title',
      render: ({ student }) => <Person name={student.fullName}>{student.code}</Person>,
    },
    {
      key: 'strip',
      header: 'Chuyên cần theo buổi',
      className: 'w-full min-w-52',
      phone: 'block',
      render: ({ statuses, late, excused }) => (
        <>
          <AttendanceStrip
            cells={held.map(({ meetingId, startAt, index }) => ({
              key: meetingId,
              startAt,
              status: statuses[index],
            }))}
          />
          <p className="mt-1.5 text-sm text-muted tabular-nums">
            Muộn {late} · Có phép {excused}
          </p>
        </>
      ),
    },
    {
      key: 'absent',
      header: 'Vắng',
      align: 'right',
      phoneLabel: 'Vắng',
      className: 'whitespace-nowrap',
      render: ({ absent, absenceRate }) => `${absent} (${formatPercent(absenceRate)})`,
    },
    {
      key: 'level',
      header: 'Mức',
      phone: 'end',
      render: ({ level }) => <LevelBadge level={level} />,
    },
  ];
  return (
    <Card flush>
      <div className="border-b border-line px-4 py-3">
        <StripLegend />
      </div>
      <DataTable
        label="Chuyên cần của sinh viên"
        columns={columns}
        rows={students}
        rowKey={({ student }) => student.id}
        empty={<EmptyState title="Lớp chưa có sinh viên" />}
      />
    </Card>
  );
}

function Meetings({ byMeeting }) {
  const now = useNow(30_000);
  const [opening, setOpening] = useState(null);
  const count = (key) => (row) => (row.session ? row[key] : '–');
  const columns = [
    {
      key: 'startAt',
      header: 'Buổi',
      className: 'w-full whitespace-nowrap',
      phone: 'title',
      render: ({ startAt, endAt, room }) => (
        <>
          <span className="block font-medium tabular-nums">
            {weekdayLabel(startAt)}, {formatDate(startAt)}
          </span>
          <span className="block text-sm text-muted tabular-nums">
            {formatTimeRange(startAt, endAt)} · Phòng {room}
          </span>
        </>
      ),
    },
    ...Object.entries(STATUS_LABELS).map(([status, label]) => ({
      key: status,
      header: label,
      align: 'right',
      phoneLabel: label,
      render: count(status),
    })),
    {
      key: 'actions',
      phone: 'block',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      render: ({ meetingId, ...meeting }) => (
        <span className="inline-flex">
          <MeetingActions meeting={{ ...meeting, id: meetingId }} now={now} onOpen={setOpening} />
        </span>
      ),
    },
  ];
  return (
    <Card flush>
      <DataTable
        label="Các buổi học"
        columns={columns}
        rows={byMeeting}
        rowKey={({ meetingId }) => meetingId}
        empty={<EmptyState title="Lớp chưa có buổi học nào" />}
      />
      {opening && <OpenSessionDialog meeting={opening} onClose={() => setOpening(null)} />}
    </Card>
  );
}
