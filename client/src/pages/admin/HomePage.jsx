import { FileUp, UserPlus } from 'lucide-react';
import { Link } from 'react-router';
import { AtRiskTable } from '../../components/AtRiskTable.jsx';
import { buttonClass } from '../../components/Button.jsx';
import { Bar, StatusBars, TotalResults } from '../../components/charts/Bars.jsx';
import { RateLine } from '../../components/charts/RateLine.jsx';
import { ExportLink } from '../../components/ExportLink.jsx';
import { Card, PageHeader, StatRow } from '../../components/Page.jsx';
import { SemesterSelect } from '../../components/SemesterSelect.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { formatPercent, formatRate, formatShortDate, fromInputs } from '../../lib/format.js';
import { query as queryString } from '../../lib/api.js';
import { useOverview } from '../../lib/useOverview.js';

const WEEKS = 'Tỉ lệ đi học theo tuần';
const LOWEST = 6;
const SHORTCUT = buttonClass({ variant: 'secondary' });

export function HomePage() {
  const { query, exportPath, ...picker } = useOverview();
  const { semester } = picker;
  return (
    <>
      <PageHeader title="Tổng quan" note="Tình hình đi học của cả khoa trong học kỳ">
        <Link to="/admin/timetable?import" className={SHORTCUT}>
          <FileUp size={18} aria-hidden />
          Nhập thời khóa biểu
        </Link>
        <Link to="/admin/users" className={SHORTCUT}>
          <UserPlus size={18} aria-hidden />
          Quản lý tài khoản
        </Link>
        <SemesterSelect {...picker} />
      </PageHeader>
      <QueryView query={query} rows={8}>
        {({ totals, statusCounts, byWeek, byClass, atRisk }) => (
          <div className="flex flex-col gap-5">
            <StatRow
              items={[
                {
                  label: 'Sinh viên',
                  value: totals.students,
                  link: {
                    to: `/admin/users${queryString({ role: 'student', semester })}`,
                    text: 'Xem danh sách',
                  },
                },
                {
                  label: 'Lớp học phần',
                  value: totals.classes,
                  link: { to: `/admin/classes${queryString({ semester })}`, text: 'Xem các lớp' },
                },
                {
                  label: 'Tỉ lệ đi học',
                  value: formatRate(totals.attendanceRate),
                  link: { to: `/admin/reports${queryString({ semester })}`, text: 'Xem theo lớp' },
                },
                {
                  label: 'Sinh viên có nguy cơ',
                  value: totals.atRisk,
                  // One student can be at risk in several classes, so the table can be longer.
                  note: `${atRisk.length} lượt cảnh báo`,
                },
              ]}
            />
            <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
              <Card title={WEEKS} className="min-w-0">
                <RateLine
                  title={WEEKS}
                  unit="Tuần từ"
                  average={totals.attendanceRate}
                  points={byWeek.map(({ weekStart, attendanceRate }) => {
                    const label = formatShortDate(fromInputs(weekStart, '12:00'));
                    return {
                      key: weekStart,
                      label,
                      detail: `Tuần từ ${label}`,
                      rate: attendanceRate,
                    };
                  })}
                />
              </Card>
              <Card title="Theo trạng thái" action={<TotalResults counts={statusCounts} />}>
                <StatusBars counts={statusCounts} />
              </Card>
            </div>
            <div className="grid items-start gap-5 xl:grid-cols-[3fr_2fr]">
              <Card
                flush
                title="Sinh viên có nguy cơ"
                action={<ExportLink path={exportPath} />}
                className="min-w-0"
              >
                {atRisk.length > totals.atRisk && (
                  <p className="border-b border-line px-4 py-2.5 text-sm text-muted">
                    {totals.atRisk} sinh viên, {atRisk.length} lượt: một người có thể bị cảnh báo ở
                    nhiều lớp.
                  </p>
                )}
                <AtRiskTable rows={atRisk} classesPath="/admin/reports/classes" />
              </Card>
              <LowestClasses classes={byClass} />
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}

function LowestClasses({ classes }) {
  const lowest = classes
    .filter(({ attendanceRate }) => attendanceRate !== null)
    .toSorted((a, b) => a.attendanceRate - b.attendanceRate)
    .slice(0, LOWEST);
  return (
    <Card flush title="Lớp có tỉ lệ đi học thấp nhất">
      {lowest.length === 0 ? (
        <EmptyState title="Chưa có lớp nào được điểm danh" />
      ) : (
        <ul className="divide-y divide-line">
          {lowest.map(({ class: courseClass, subject, attendanceRate, atRisk }) => (
            <li key={courseClass.id}>
              <Link
                to={`/admin/reports/classes/${courseClass.id}`}
                className="block px-4 py-3 transition-colors hover:bg-ground"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">{subject.name}</span>
                  <span className="font-medium tabular-nums">{formatPercent(attendanceRate)}</span>
                </span>
                <span className="mb-2 flex justify-between gap-3 text-sm text-muted tabular-nums">
                  <span>{courseClass.code}</span>
                  <span>{atRisk > 0 ? `${atRisk} có nguy cơ` : 'Không có nguy cơ'}</span>
                </span>
                <Bar rate={attendanceRate} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
