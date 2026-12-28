import { Link } from 'react-router';
import { DataTable, Pager } from '../../components/DataTable.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { SearchBox } from '../../components/Search.jsx';
import { EmptyState } from '../../components/States.jsx';
import { useList } from '../../lib/useList.js';

const COLUMNS = [
  {
    key: 'subject',
    header: 'Lớp học phần',
    className: 'w-full',
    phone: 'title',
    render: (item) => (
      <Link
        to={`/lecturer/classes/${item.id}`}
        className="block min-w-48 text-primary underline-offset-4 hover:underline"
      >
        <span className="block font-medium">{item.subject.name}</span>
        <span className="block text-sm text-muted">{item.code}</span>
      </Link>
    ),
  },
  { key: 'semester', header: 'Học kỳ', className: 'whitespace-nowrap' },
  { key: 'studentCount', header: 'Sĩ số', align: 'right', phoneLabel: 'Sĩ số' },
];

export function ClassesPage() {
  const list = useList('/classes');
  return (
    <>
      <PageHeader title="Lớp của tôi" />
      <Card flush>
        <div className="border-b border-line p-3">
          <SearchBox
            placeholder="Tìm mã lớp hoặc tên môn"
            value={list.filters.search}
            onChange={list.setFilter('search')}
          />
        </div>
        <DataTable
          label="Danh sách lớp của tôi"
          columns={COLUMNS}
          rows={list.rows}
          query={list.query}
          empty={
            <EmptyState title="Không có lớp nào">
              Thư ký khoa là người phân công lớp cho bạn.
            </EmptyState>
          }
        />
        <Pager {...list.pager} />
      </Card>
    </>
  );
}
