import { useEffect, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { AttendanceStrip, StripLegend } from '../../components/AttendanceStrip.jsx';
import { LevelBadge, StatusBadge, StatusCounts } from '../../components/Badges.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { FilterSelect } from '../../components/Search.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import {
  formatDate,
  formatPercent,
  formatTime,
  formatTimeRange,
  weekdayLabel,
} from '../../lib/format.js';
import { useAttendance } from '../../lib/useAttendance.js';

export function HistoryPage() {
  const query = useAttendance();
  return (
    <>
      <PageHeader title="Lịch sử điểm danh" />
      <QueryView query={query}>
        {({ classes, records }) =>
          classes.length === 0 ? (
            <EmptyState title="Bạn chưa có lớp học phần nào" />
          ) : (
            <History classes={classes} records={records} />
          )
        }
      </QueryView>
    </>
  );
}

function History({ classes, records }) {
  const [params, setParams] = useSearchParams();
  const { key, state } = useLocation();
  const meetings = useRef(null);
  const asked = params.get('class');
  const classId = classes.some((item) => item.class.id === asked) ? asked : '';
  // The filtered list is below the summary, out of sight on a phone.
  useEffect(() => {
    if (state?.toMeetings) meetings.current.scrollIntoView();
  }, [key, state]);
  const shown = records.filter((record) => !classId || record.class.id === classId);
  return (
    <div className="flex flex-col gap-5">
      <Card flush>
        <div className="border-b border-line px-4 py-3">
          <StripLegend />
        </div>
        <ul className="divide-y divide-line">
          {classes.map((item) => (
            <li
              key={item.class.id}
              aria-label={`${item.subject.name}, ${item.class.code}`}
              className="px-4 py-4"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 leading-snug">
                  <Link
                    to={`?class=${item.class.id}`}
                    state={{ toMeetings: true }}
                    aria-label={`Xem từng buổi môn ${item.subject.name}, ${item.class.code}`}
                    className="tap-area block font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {item.subject.name}
                  </Link>
                  <span className="block text-sm text-muted">
                    {[item.class.code, item.class.semester].filter(Boolean).join(' · ')}
                  </span>
                </p>
                <LevelBadge level={item.level} />
              </div>
              <div className="my-3">
                <AttendanceStrip
                  large
                  cells={records
                    .filter((record) => record.class.id === item.class.id)
                    .toReversed()
                    .map(({ meeting, status }) => ({
                      key: meeting.id,
                      startAt: meeting.startAt,
                      status,
                    }))}
                />
              </div>
              <StatusCounts counts={item} />
              <p className="mt-2.5 text-sm text-muted tabular-nums">
                Tỉ lệ vắng{' '}
                <span className="font-medium text-ink">{formatPercent(item.absenceRate)}</span> trên{' '}
                {item.totalMeetings} buổi · Ngưỡng {item.absenceLimitPercent}%
              </p>
            </li>
          ))}
        </ul>
      </Card>
      <div ref={meetings} className="scroll-mt-4">
        <Card
          flush
          title="Từng buổi"
          action={
            <FilterSelect
              label="Lọc theo lớp"
              value={classId}
              onChange={({ target }) =>
                setParams(target.value ? { class: target.value } : {}, { replace: true })
              }
            >
              <option value="">Mọi lớp</option>
              {classes.map((item) => (
                <option key={item.class.id} value={item.class.id}>
                  {[item.subject.name, item.class.code, item.class.semester]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))}
            </FilterSelect>
          }
        >
          {shown.length === 0 ? (
            <EmptyState title="Chưa có buổi nào được điểm danh" />
          ) : (
            <ul aria-label="Từng buổi" className="divide-y divide-line">
              {shown.map(({ meeting, class: courseClass, subject, status, checkedAt }) => (
                <li key={meeting.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <p className="min-w-0">
                    <span className="block font-medium">{subject.name}</span>
                    <span className="block text-sm text-muted tabular-nums">
                      {weekdayLabel(meeting.startAt)}, {formatDate(meeting.startAt)} ·{' '}
                      {formatTimeRange(meeting.startAt, meeting.endAt)}
                      <br />
                      {courseClass.code}
                      {checkedAt && ` · điểm danh lúc ${formatTime(checkedAt)}`}
                    </span>
                  </p>
                  <StatusBadge status={status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
