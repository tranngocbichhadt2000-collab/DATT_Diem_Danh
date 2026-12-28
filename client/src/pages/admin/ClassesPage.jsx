import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '../../components/Button.jsx';
import { DataTable, Pager } from '../../components/DataTable.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { FilterSelect, SearchBox } from '../../components/Search.jsx';
import { EmptyState } from '../../components/States.jsx';
import { useList } from '../../lib/useList.js';
import { useSemesters } from '../../lib/useOverview.js';
import { ClassForm } from './ClassForm.jsx';

const COLUMNS = [
  {
    key: 'code',
    header: 'Mã lớp',
    phone: 'title',
    className: 'font-medium whitespace-nowrap',
    render: (item) => (
      <Link
        to={`/admin/classes/${item.id}`}
        className="tap-area inline-block text-primary underline-offset-4 hover:underline"
      >
        {item.code}
      </Link>
    ),
  },
  {
    key: 'subject',
    header: 'Môn học',
    className: 'w-full',
    phone: 'block',
    render: (item) => item.subject.name,
  },
  {
    key: 'lecturer',
    header: 'Giảng viên',
    className: 'whitespace-nowrap',
    render: (item) => item.lecturer.fullName,
  },
  { key: 'semester', header: 'Học kỳ', className: 'whitespace-nowrap' },
  { key: 'studentCount', header: 'Sĩ số', align: 'right', phoneLabel: 'Sĩ số' },
];

export function ClassesPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const list = useList('/classes', { semester: params.get('semester') ?? '' });
  const semesters = useSemesters().data?.items ?? [];
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="Lớp học phần">
        <Button icon={Plus} onClick={() => setCreating(true)}>
          Thêm lớp học phần
        </Button>
      </PageHeader>
      <Card flush>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <SearchBox
            placeholder="Tìm mã lớp hoặc tên môn"
            value={list.filters.search}
            onChange={list.setFilter('search')}
          />
          <FilterSelect
            label="Lọc theo học kỳ"
            value={list.filters.semester}
            onChange={list.setFilter('semester')}
          >
            <option value="">Mọi học kỳ</option>
            {semesters.map((semester) => (
              <option key={semester}>{semester}</option>
            ))}
          </FilterSelect>
        </div>
        <DataTable
          label="Danh sách lớp học phần"
          columns={COLUMNS}
          rows={list.rows}
          query={list.query}
          empty={<EmptyState title="Không có lớp học phần nào khớp" />}
        />
        <Pager {...list.pager} />
      </Card>
      {creating && (
        <ClassForm
          defaultSemester={semesters[0]}
          onClose={() => setCreating(false)}
          onSaved={({ class: created }) => navigate(`/admin/classes/${created.id}`)}
        />
      )}
    </>
  );
}
