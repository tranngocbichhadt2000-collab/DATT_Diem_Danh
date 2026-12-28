import { useState } from 'react';
import { Link } from 'react-router';
import { formatPercent } from '../lib/format.js';
import { Person } from './Avatar.jsx';
import { LevelBadge } from './Badges.jsx';
import { Button } from './Button.jsx';
import { DataTable } from './DataTable.jsx';
import { EmptyState } from './States.jsx';

const SHOWN = 6;
const COLUMNS = [
  {
    key: 'student',
    header: 'Sinh viên',
    className: 'whitespace-nowrap',
    phone: 'title',
    render: ({ student }) => <Person name={student.fullName}>{student.code}</Person>,
  },
  {
    key: 'class',
    header: 'Lớp học phần',
    className: 'w-full',
    phone: 'block',
    render: ({ class: courseClass }) => (
      <>
        <Link
          to={courseClass.path}
          className="tap-area block underline-offset-4 hover:text-primary hover:underline max-sm:text-sm"
        >
          {courseClass.subjectName}
        </Link>
        <span className="block text-sm text-muted">{courseClass.code}</span>
      </>
    ),
  },
  {
    key: 'absent',
    header: 'Vắng',
    align: 'right',
    className: 'whitespace-nowrap',
    phoneLabel: 'Vắng',
    render: ({ absent, absenceRate }) => `${absent} buổi (${formatPercent(absenceRate)})`,
  },
  {
    key: 'level',
    header: 'Mức',
    phone: 'end',
    render: ({ level }) => <LevelBadge level={level} />,
  },
];

const ONE_CLASS = COLUMNS.filter(({ key }) => key !== 'class').map((column) =>
  column.key === 'student' ? { ...column, className: 'w-full' } : column,
);

// rows: [{ student, class?: { id, code, subjectName }, absent, absenceRate, level }]
// classesPath: where the page of a class is, needed when the rows have classes
export function AtRiskTable({ rows, classesPath }) {
  const [all, setAll] = useState(false);
  const withClass = rows.some((row) => row.class);
  const shown = (all ? rows : rows.slice(0, SHOWN)).map((row) =>
    row.class ? { ...row, class: { ...row.class, path: `${classesPath}/${row.class.id}` } } : row,
  );
  return (
    <>
      <DataTable
        label="Sinh viên có nguy cơ"
        columns={withClass ? COLUMNS : ONE_CLASS}
        rows={shown}
        rowKey={(row) => `${row.class?.id} ${row.student.id}`}
        empty={<EmptyState title="Chưa có sinh viên nào gần ngưỡng vắng" />}
      />
      {!all && rows.length > SHOWN && (
        <div className="border-t border-line p-2">
          <Button variant="ghost" className="w-full" onClick={() => setAll(true)}>
            Xem tất cả {rows.length} lượt cảnh báo
          </Button>
        </div>
      )}
    </>
  );
}
