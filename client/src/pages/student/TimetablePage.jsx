import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { StatusBadge } from '../../components/Badges.jsx';
import { PageHeader } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { MeetingBlock, WeekGrid, WeekSwitcher } from '../../components/WeekView.jsx';
import { api, query } from '../../lib/api.js';
import { addDays, dateOrToday, startOfWeek } from '../../lib/format.js';

export function TimetablePage() {
  const [params, setParams] = useSearchParams();
  const date = dateOrToday(params.get('date'));
  const monday = startOfWeek(date);
  const range = { from: monday, to: addDays(monday, 6) };
  const meetings = useQuery({
    queryKey: ['/meetings', range],
    queryFn: async () => (await api.get(`/meetings${query(range)}`)).items,
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Lịch học" />
      <div className="mb-4">
        <WeekSwitcher date={date} onChange={(next) => setParams({ date: next })} />
      </div>
      <QueryView query={meetings} rows={5}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Tuần này không có buổi học nào" />
          ) : (
            <WeekGrid
              date={date}
              meetings={items}
              renderMeeting={(meeting) => (
                <MeetingBlock meeting={meeting}>
                  <p className="text-muted">{meeting.lecturer.fullName}</p>
                  {meeting.myStatus && (
                    <p className="mt-1.5">
                      <StatusBadge status={meeting.myStatus} />
                    </p>
                  )}
                </MeetingBlock>
              )}
            />
          )
        }
      </QueryView>
    </>
  );
}
