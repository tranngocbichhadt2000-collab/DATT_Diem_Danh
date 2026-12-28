import { useState } from 'react';
import { Link } from 'react-router';
import { Person } from '../../components/Avatar.jsx';
import { Badge, StatusBadge } from '../../components/Badges.jsx';
import { DataTable, Pager } from '../../components/DataTable.jsx';
import { Input, Select } from '../../components/Field.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { PickerField } from '../../components/Search.jsx';
import { EmptyState } from '../../components/States.jsx';
import {
  addDays,
  formatDate,
  formatTime,
  formatTimeRange,
  METHOD_LABELS,
  STATUS_LABELS,
  todayInput,
} from '../../lib/format.js';
import { useList } from '../../lib/useList.js';

const COLUMNS = [
  {
    key: 'meeting',
    header: 'Buổi học',
    phone: 'title',
    className: 'whitespace-nowrap',
    render: ({ meeting }) => (
      <>
        <span className="block font-medium tabular-nums">{formatDate(meeting.startAt)}</span>
        <span className="block text-sm text-muted tabular-nums">
          {formatTimeRange(meeting.startAt, meeting.endAt)}
        </span>
      </>
    ),
  },
  {
    key: 'student',
    header: 'Sinh viên',
    phone: 'block',
    className: 'whitespace-nowrap',
    render: ({ student }) => <Person name={student.fullName}>{student.code}</Person>,
  },
  {
    key: 'class',
    header: 'Lớp học phần',
    phone: 'block',
    className: 'w-full min-w-32',
    render: ({ class: courseClass, subject }) => (
      <>
        <span className="block">{subject.name}</span>
        <span className="block text-sm text-muted">{courseClass.code}</span>
      </>
    ),
  },
  {
    key: 'status',
    header: 'Kết quả',
    phone: 'block',
    className: 'whitespace-nowrap',
    render: ({ status, method, checkedAt, edited }) => (
      <>
        <span className="flex items-center gap-1.5">
          <StatusBadge status={status} />
          {edited && <Badge>Đã sửa</Badge>}
        </span>
        {checkedAt && (
          <span className="mt-0.5 block text-sm text-muted tabular-nums">
            {METHOD_LABELS[method]} lúc {formatTime(checkedAt)}
          </span>
        )}
      </>
    ),
  },
  {
    key: 'actions',
    phone: 'block',
    header: <span className="sr-only">Thao tác</span>,
    align: 'right',
    render: ({ meeting, class: courseClass }) => (
      <Link
        to={`/admin/meetings/${meeting.id}/records`}
        aria-label={`Xem và sửa buổi ${courseClass.code} ngày ${formatDate(meeting.startAt)}`}
        className="inline-flex min-h-11 items-center font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline"
      >
        Xem và sửa
      </Link>
    ),
  },
];

export function AttendanceDataPage() {
  const today = todayInput();
  const list = useList('/records', {
    classId: '',
    from: addDays(today, -30),
    to: today,
    status: '',
  });
  const [courseClass, setCourseClass] = useState(null);
  return (
    <>
      <PageHeader title="Dữ liệu điểm danh" />
      <Card flush>
        <div className="grid items-start gap-3 border-b border-line p-4 sm:grid-cols-2 xl:grid-cols-[1.3fr_1.6fr_1fr_1fr_1fr]">
          <Input
            label="Sinh viên"
            type="search"
            placeholder="Mã số hoặc họ tên"
            value={list.filters.search}
            onChange={list.setFilter('search')}
          />
          <PickerField
            label="Lớp học phần"
            placeholder="Gõ mã lớp hoặc tên môn"
            path="/classes"
            value={courseClass}
            describe={(item) => `${item.code} · ${item.subject.name}`}
            onChange={(item) => {
              setCourseClass(item);
              list.setFilter('classId')({ target: { value: item?.id ?? '' } });
            }}
          />
          <Input
            label="Từ ngày"
            type="date"
            value={list.filters.from}
            onChange={list.setFilter('from')}
          />
          <Input
            label="Đến ngày"
            type="date"
            value={list.filters.to}
            onChange={list.setFilter('to')}
          />
          <Select
            label="Trạng thái"
            value={list.filters.status}
            onChange={list.setFilter('status')}
          >
            <option value="">Tất cả</option>
            {Object.entries(STATUS_LABELS).map(([status, label]) => (
              <option key={status} value={status}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <DataTable
          label="Dữ liệu điểm danh"
          columns={COLUMNS}
          rows={list.rows}
          query={list.query}
          empty={
            <EmptyState title="Không có kết quả nào khớp">
              Thử nới khoảng ngày hoặc bỏ bớt điều kiện lọc.
            </EmptyState>
          }
        />
        <Pager {...list.pager} />
      </Card>
    </>
  );
}
