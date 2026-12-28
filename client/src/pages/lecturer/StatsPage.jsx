import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { AtRiskTable } from '../../components/AtRiskTable.jsx';
import { StatusBars, TotalResults } from '../../components/charts/Bars.jsx';
import { RateLine } from '../../components/charts/RateLine.jsx';
import { ExportLink } from '../../components/ExportLink.jsx';
import { OpenSessionNote } from '../../components/OpenSessionNote.jsx';
import { Card, PageHeader, StatRow } from '../../components/Page.jsx';
import { FilterSelect } from '../../components/Search.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { api } from '../../lib/api.js';
import { formatDate, formatRate, formatShortDate } from '../../lib/format.js';
import { useSemesters } from '../../lib/useOverview.js';

const MEETINGS = 'Tỉ lệ đi học theo buổi';

const PAGE_SIZE = 100;
async function allClasses() {
  const items = [];
  for (let page = 1; ; page += 1) {
    const next = await api.get(`/classes?page=${page}&pageSize=${PAGE_SIZE}`);
    items.push(...next.items);
    if (next.items.length < PAGE_SIZE) return items;
  }
}

export function StatsPage() {
  const [params, setParams] = useSearchParams();
  const classes = useQuery({
    queryKey: ['/classes', 'all'],
    queryFn: allClasses,
  });
  const semesters = useSemesters();
  return (
    <QueryView query={classes.isSuccess ? semesters : classes}>
      {({ current }) => {
        const items = classes.data;
        if (items.length === 0) {
          return (
            <>
              <PageHeader title="Thống kê" />
              <EmptyState title="Bạn chưa được phân công lớp nào" />
            </>
          );
        }
        const chosen =
          items.find(({ id }) => id === params.get('class')) ??
          items.find(({ semester }) => semester === current) ??
          items[0];
        return (
          <>
            <PageHeader title="Thống kê">
              <FilterSelect
                label="Lớp học phần"
                value={chosen.id}
                onChange={(event) => setParams({ class: event.target.value })}
              >
                {items.map(({ id, code, subject }) => (
                  <option key={id} value={id}>
                    {code} · {subject.name}
                  </option>
                ))}
              </FilterSelect>
              <ExportLink path={`/reports/classes/${chosen.id}/export`} />
            </PageHeader>
            <ClassStats key={chosen.id} classId={chosen.id} />
          </>
        );
      }}
    </QueryView>
  );
}

function ClassStats({ classId }) {
  const query = useQuery({
    queryKey: ['/reports', 'class', classId],
    queryFn: () => api.get(`/reports/classes/${classId}`),
  });
  return (
    <QueryView query={query} rows={8}>
      {({ summary, byMeeting, totalMeetings, students }) => {
        const taken = byMeeting.filter(({ session }) => session?.status === 'closed');
        const atRisk = students
          .filter(({ level }) => level !== 'ok')
          .toSorted((a, b) => b.absenceRate - a.absenceRate);
        return (
          <div className="flex flex-col gap-5">
            <OpenSessionNote meetings={byMeeting}>
              Tỉ lệ đi học và các biểu đồ chỉ tính các buổi đã đóng.
            </OpenSessionNote>
            <StatRow
              items={[
                { label: 'Tỉ lệ đi học', value: formatRate(summary.attendanceRate) },
                { label: 'Buổi đã điểm danh', value: `${taken.length}/${totalMeetings}` },
                { label: 'Sinh viên', value: students.length },
                { label: 'Có nguy cơ', value: atRisk.length },
              ]}
            />
            <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
              <Card title={MEETINGS} className="min-w-0">
                <RateLine
                  title={MEETINGS}
                  average={summary.attendanceRate}
                  unit="Buổi"
                  points={taken
                    .map(({ meetingId, startAt, present, late, absent, excused }) => ({
                      key: meetingId,
                      label: formatShortDate(startAt),
                      detail: `Buổi ${formatDate(startAt)}`,
                      total: present + late + absent + excused,
                      attended: present + late,
                    }))
                    .filter(({ total }) => total > 0)
                    .map((point) => ({ ...point, rate: point.attended / point.total }))}
                />
              </Card>
              <Card title="Theo trạng thái" action={<TotalResults counts={summary} />}>
                <StatusBars counts={summary} />
              </Card>
            </div>
            <Card
              flush
              title="Sinh viên có nguy cơ"
              className="min-w-0"
              action={
                <Link
                  to={`/lecturer/classes/${classId}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
                >
                  Xem cả lớp
                </Link>
              }
            >
              <AtRiskTable rows={atRisk} />
            </Card>
          </div>
        );
      }}
    </QueryView>
  );
}
