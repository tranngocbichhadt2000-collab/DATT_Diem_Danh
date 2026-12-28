import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { AtRiskTable } from '../../components/AtRiskTable.jsx';
import { PhaseBadge } from '../../components/Badges.jsx';
import { Bar } from '../../components/charts/Bars.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { api } from '../../lib/api.js';
import { formatDate, formatTimeRange, weekdayLabel } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import { MeetingActions, OpenSessionDialog } from './MeetingActions.jsx';

function Turnout({ session, attended, studentCount }) {
  return (
    <div className="mt-2 max-w-sm">
      <p className="mb-1.5 text-sm tabular-nums">
        <span className="font-medium">
          {session.status === 'open' ? 'Đang mở điểm danh' : 'Đã điểm danh'}
        </span>{' '}
        {attended}/{studentCount} sinh viên
      </p>
      <Bar rate={studentCount > 0 ? attended / studentCount : 0} className="bg-present" />
    </div>
  );
}

export function HomePage() {
  const now = useNow(30_000);
  const [opening, setOpening] = useState(null);
  const query = useQuery({
    queryKey: ['/reports', 'lecturer-home'],
    queryFn: () => api.get('/reports/lecturer-home'),
    refetchInterval: 30_000,
  });
  return (
    <>
      <PageHeader title="Hôm nay" note={`${weekdayLabel(now)}, ${formatDate(now)}`} />
      <QueryView query={query}>
        {({ today, withoutAttendance, atRisk }) => (
          <div className="flex flex-col gap-5">
            <Card flush title="Buổi dạy hôm nay">
              {today.length === 0 ? (
                <EmptyState title="Hôm nay bạn không có buổi dạy nào">
                  <Link to="/lecturer/classes" className="text-primary underline">
                    Xem các lớp của tôi
                  </Link>
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {today.map((meeting) => (
                    <li
                      key={meeting.id}
                      className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4"
                    >
                      <p className="min-w-32 text-lg font-semibold whitespace-nowrap tabular-nums">
                        {formatTimeRange(meeting.startAt, meeting.endAt)}
                      </p>
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-semibold">{meeting.subject.name}</span>
                          {meeting.status !== 'cancelled' && (
                            <PhaseBadge meeting={meeting} now={now} />
                          )}
                        </p>
                        <p className="text-muted">
                          {meeting.class.code} · Phòng {meeting.room} · {meeting.studentCount} sinh
                          viên
                        </p>
                        {meeting.session && <Turnout {...meeting} />}
                      </div>
                      <MeetingActions meeting={meeting} now={now} onOpen={setOpening} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card flush title="Buổi chưa điểm danh">
              {withoutAttendance.length === 0 ? (
                <EmptyState title="Không sót buổi nào" />
              ) : (
                <ul className="divide-y divide-line">
                  {withoutAttendance.map((meeting) => (
                    <li
                      key={meeting.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">{meeting.subject.name}</p>
                        <p className="text-sm text-muted">
                          {meeting.class.code} · {formatDate(meeting.startAt)} ·{' '}
                          {formatTimeRange(meeting.startAt, meeting.endAt)}
                        </p>
                      </div>
                      <MeetingActions meeting={meeting} now={now} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card flush title="Sinh viên có nguy cơ">
              <AtRiskTable rows={atRisk} classesPath="/lecturer/classes" />
            </Card>
          </div>
        )}
      </QueryView>
      {opening && <OpenSessionDialog meeting={opening} onClose={() => setOpening(null)} />}
    </>
  );
}
