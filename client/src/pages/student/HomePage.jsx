import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  LevelBadge,
  PhaseBadge,
  StatusBadge,
  StatusCounts,
} from '../../components/Badges.jsx';
import { buttonClass } from '../../components/Button.jsx';
import { StackedBar } from '../../components/charts/Bars.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { api, query } from '../../lib/api.js';
import { useUser } from '../../lib/auth.js';
import {
  formatDate,
  formatPercent,
  formatTime,
  STATUS_LABELS,
  todayInput,
  weekdayLabel,
} from '../../lib/format.js';
import { useAttendance } from '../../lib/useAttendance.js';
import { useNow } from '../../lib/useNow.js';

const POLL_MS = 15_000;

// "Trần Minh Anh" is greeted as "Minh Anh".
const shortName = (fullName) => {
  const words = fullName.split(' ');
  return words.slice(words.length > 2 ? -2 : -1).join(' ');
};

export function HomePage() {
  const now = useNow(30_000);
  const user = useUser();
  const today = todayInput();
  const meetings = useQuery({
    queryKey: ['/meetings', { from: today, to: today }],
    queryFn: async () => (await api.get(`/meetings${query({ from: today, to: today })}`)).items,
    refetchInterval: POLL_MS,
  });
  const attendance = useAttendance({ refetchInterval: POLL_MS });
  const atRisk = attendance.data?.classes.filter(({ level }) => level !== 'ok') ?? [];
  return (
    <>
      <PageHeader
        title={`Chào ${shortName(user.fullName)}`}
        note={`${weekdayLabel(now)}, ${formatDate(now)}`}
      />
      <QueryView query={meetings}>
        {(items) => (
          <div className="flex flex-col gap-5">
            <OpenSessions meetings={items} />
            <Card flush title="Hôm nay">
              {items.length === 0 ? (
                <EmptyState title="Hôm nay bạn không có buổi học nào">
                  <Link to="/student/timetable" className="text-primary underline">
                    Xem lịch cả tuần
                  </Link>
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {items.map((meeting) => (
                    <TodayRow key={meeting.id} meeting={meeting} now={now} />
                  ))}
                </ul>
              )}
            </Card>
            {atRisk.length > 0 && <AtRisk classes={atRisk} />}
            {attendance.data && (
              <Semester name={attendance.data.currentSemester} classes={attendance.data.classes} />
            )}
          </div>
        )}
      </QueryView>
    </>
  );
}

function OpenSessions({ meetings }) {
  const titleId = useId();
  const open = meetings.filter(({ session, myStatus }) => session?.status === 'open' && !myStatus);
  if (open.length === 0) return null;
  return (
    <section aria-labelledby={titleId} className="rounded-xl bg-primary p-5 text-white">
      <h2 id={titleId} className="font-medium">
        Đang mở điểm danh
      </h2>
      <ul className="mt-2 flex flex-col gap-3">
        {open.map(({ id, subject, class: courseClass, room }) => (
          <li key={id}>
            <p className="text-xl font-semibold">{subject.name}</p>
            <p className="text-white/85">
              {courseClass.code} · Phòng {room}
            </p>
          </li>
        ))}
      </ul>
      <Link
        to="/checkin"
        className="mt-4 flex min-h-13 items-center justify-center rounded-lg bg-white font-semibold text-primary hover:bg-primary-soft"
      >
        Điểm danh ngay
      </Link>
    </section>
  );
}

function TodayRow({ meeting, now }) {
  const { startAt, endAt, subject, class: courseClass, room, status, myStatus } = meeting;
  const cancelled = status === 'cancelled';
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <p className="w-12 shrink-0 leading-tight tabular-nums">
        <span className="block font-semibold">{formatTime(startAt)}</span>
        <span className="block text-sm text-muted">{formatTime(endAt)}</span>
      </p>
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${cancelled ? 'text-muted line-through' : ''}`}>
          {subject.name}
        </p>
        <p className="text-sm text-muted">
          {courseClass.code}
          <span className="block">Phòng {room}</span>
        </p>
      </div>
      {cancelled && <Badge>Đã hủy</Badge>}
      {!cancelled &&
        (myStatus ? <StatusBadge status={myStatus} /> : <PhaseBadge meeting={meeting} now={now} />)}
    </li>
  );
}

function AtRisk({ classes }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-line bg-surface p-4">
      <h2 id={titleId} className="font-semibold">
        Chuyên cần
      </h2>
      <ul className="mt-2 divide-y divide-line">
        {classes.map((item) => (
          <li key={item.class.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <Link
                to={`/student/history?class=${item.class.id}`}
                state={{ toMeetings: true }}
                className="tap-area block font-medium text-primary underline-offset-4 hover:underline"
              >
                {item.subject.name}
              </Link>
              <span className="block text-sm text-muted tabular-nums">
                Vắng {item.absent}/{item.totalMeetings} buổi ({formatPercent(item.absenceRate)}),
                ngưỡng {item.absenceLimitPercent}%
              </span>
            </span>
            <LevelBadge level={item.level} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// All classes of the running semester together.
function Semester({ name, classes }) {
  const titleId = useId();
  const current = classes.filter((item) => item.class.semester === name);
  const counts = Object.fromEntries(
    Object.keys(STATUS_LABELS).map((status) => [
      status,
      current.reduce((sum, item) => sum + item[status], 0),
    ]),
  );
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (current.length === 0) return null;
  const attended = counts.present + counts.late;
  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={titleId} className="font-semibold">
          Chuyên cần học kỳ này
        </h2>
        <p className="text-sm text-muted">{name}</p>
      </div>
      {total === 0 ? (
        <p className="mt-2 text-muted">Chưa có buổi nào được điểm danh</p>
      ) : (
        <>
          <p className="mt-2 mb-3 flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-3xl font-semibold tracking-tight">
              {formatPercent(attended / total)}
            </span>
            <span className="text-muted">
              đi học, {attended}/{total} buổi
            </span>
          </p>
          <StackedBar counts={counts} />
          <StatusCounts counts={counts} className="mt-4" />
        </>
      )}
      <Link
        to="/student/history"
        className={buttonClass({ variant: 'secondary', className: 'mt-4 w-full' })}
      >
        Xem từng lớp, từng buổi
      </Link>
    </section>
  );
}
