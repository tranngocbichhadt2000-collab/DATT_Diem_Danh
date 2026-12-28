import { Link } from 'react-router';
import { Bar } from '../../components/charts/Bars.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { ExportLink } from '../../components/ExportLink.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { SemesterSelect } from '../../components/SemesterSelect.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { formatRate } from '../../lib/format.js';
import { useOverview } from '../../lib/useOverview.js';

const COLUMNS = [
  {
    key: 'class',
    header: 'Lớp học phần',
    phone: 'title',
    render: ({ class: courseClass, subject }) => (
      <Link
        to={`/admin/reports/classes/${courseClass.id}`}
        className="block min-w-36 text-primary @4xl:whitespace-nowrap underline-offset-4 hover:underline"
      >
        <span className="block font-medium">{subject.name}</span>
        <span className="block text-sm text-muted">{courseClass.code}</span>
      </Link>
    ),
  },
  {
    key: 'lecturer',
    header: 'Giảng viên',
    className: '@4xl:whitespace-nowrap',
    render: ({ lecturer }) => lecturer.fullName,
  },
  {
    key: 'taken',
    header: 'Đã điểm danh',
    phoneLabel: 'Đã điểm danh',
    align: 'right',
    className: 'whitespace-nowrap',
    render: ({ takenMeetings, totalMeetings }) => `${takenMeetings}/${totalMeetings} buổi`,
  },
  {
    key: 'attendanceRate',
    header: 'Tỉ lệ đi học',
    phone: 'block',
    className: 'w-full min-w-36',
    render: ({ attendanceRate }) =>
      attendanceRate === null ? (
        <span className="text-muted">Chưa điểm danh</span>
      ) : (
        <span className="flex items-center gap-3">
          <Bar rate={attendanceRate} />
          <span className="w-14 shrink-0 text-right tabular-nums">
            {formatRate(attendanceRate)}
          </span>
        </span>
      ),
  },
  {
    key: 'atRisk',
    phoneLabel: 'Sinh viên có nguy cơ',
    header: 'Có nguy cơ',
    align: 'right',
    className: 'whitespace-nowrap',
  },
];

export function ReportsPage() {
  const { query, exportPath, ...semester } = useOverview();
  return (
    <>
      <PageHeader title="Báo cáo theo lớp" note="Chọn một lớp để xem từng buổi và từng sinh viên.">
        <SemesterSelect {...semester} />
        <ExportLink path={exportPath} />
      </PageHeader>
      <QueryView query={query} rows={8}>
        {({ byClass }) => (
          <Card flush>
            <DataTable
              label="Tỉ lệ đi học theo lớp"
              columns={COLUMNS}
              rows={byClass}
              rowKey={(row) => row.class.id}
              empty={<EmptyState title="Học kỳ này chưa có lớp học phần nào" />}
            />
          </Card>
        )}
      </QueryView>
    </>
  );
}
