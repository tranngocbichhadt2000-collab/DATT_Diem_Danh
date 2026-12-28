import { useQuery } from '@tanstack/react-query';
import { Pencil, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Person } from '../../components/Avatar.jsx';
import { Button, IconButton } from '../../components/Button.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { useAction } from '../../components/FormModal.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { useToast } from '../../components/Toast.jsx';
import { api } from '../../lib/api.js';
import { AddStudentsDialog } from './AddStudentsDialog.jsx';
import { ClassForm } from './ClassForm.jsx';

export function ClassDetailPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ['/classes', id],
    queryFn: async () => (await api.get(`/classes/${id}`)).class,
  });
  return (
    <QueryView query={query}>{(courseClass) => <Detail courseClass={courseClass} />}</QueryView>
  );
}

function Detail({ courseClass }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const path = `/classes/${courseClass.id}`;
  const remove = useAction({
    run: () => api.delete(path),
    refresh: ['/classes', 'semesters'],
    onDone: () => {
      navigate('/admin/classes');
      toast('Đã xóa lớp học phần');
    },
  });
  const removeStudent = useAction({
    run: (student) => api.delete(`${path}/students/${student.id}`),
    refresh: ['/classes'],
    onDone: () => {
      close();
      toast('Đã gỡ sinh viên khỏi lớp');
    },
  });

  const columns = [
    {
      key: 'person',
      header: 'Họ tên',
      className: 'whitespace-nowrap',
      phone: 'title',
      render: (student) => <Person name={student.fullName}>{student.code}</Person>,
    },
    { key: 'adminClass', header: 'Lớp', className: 'whitespace-nowrap' },
    { key: 'email', header: 'Email', className: 'w-full text-muted', wide: true },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      render: (student) => (
        <IconButton
          icon={UserMinus}
          label={`Gỡ ${student.code} khỏi lớp`}
          onClick={() => {
            removeStudent.reset();
            setDialog({ type: 'removeStudent', student });
          }}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={`${courseClass.code} · ${courseClass.subject.name}`}
        note={`${courseClass.semester} · ${courseClass.lecturer.fullName} · Ngưỡng vắng ${courseClass.absenceLimitPercent}%`}
      >
        <Button variant="secondary" icon={Pencil} onClick={() => setDialog({ type: 'form' })}>
          Sửa
        </Button>
        <Button
          variant="secondary"
          icon={Trash2}
          onClick={() => {
            remove.reset();
            setDialog({ type: 'delete' });
          }}
        >
          Xóa lớp
        </Button>
      </PageHeader>
      <Card
        flush
        title={`Sinh viên (${courseClass.students.length})`}
        action={
          <Button size="sm" icon={UserPlus} onClick={() => setDialog({ type: 'add' })}>
            Thêm sinh viên
          </Button>
        }
      >
        <DataTable
          label="Sinh viên trong lớp"
          columns={columns}
          rows={courseClass.students}
          empty={
            <EmptyState title="Lớp chưa có sinh viên">
              Thêm từng người hoặc dán cả danh sách mã số.
            </EmptyState>
          }
        />
      </Card>

      {dialog?.type === 'form' && (
        <ClassForm
          courseClass={courseClass}
          onClose={close}
          onSaved={() => {
            close();
            toast('Đã lưu lớp học phần');
          }}
        />
      )}
      {dialog?.type === 'add' && <AddStudentsDialog courseClass={courseClass} onClose={close} />}
      {dialog?.type === 'delete' && (
        <ConfirmDialog
          title={`Xóa lớp ${courseClass.code}?`}
          confirmLabel="Xóa lớp"
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onClose={close}
        >
          Chỉ xóa được lớp chưa có buổi học nào.{' '}
          {courseClass.students.length > 0 &&
            `Lớp sẽ mất cùng danh sách ${courseClass.students.length} sinh viên. `}
          Không thể hoàn tác.
        </ConfirmDialog>
      )}
      {dialog?.type === 'removeStudent' && (
        <ConfirmDialog
          title={`Gỡ ${dialog.student.code} khỏi lớp?`}
          confirmLabel="Gỡ khỏi lớp"
          busy={removeStudent.isPending}
          error={removeStudent.error}
          onConfirm={() => removeStudent.mutate(dialog.student)}
          onClose={close}
        >
          {dialog.student.fullName} sẽ không điểm danh được lớp này nữa. Kết quả cũ vẫn được giữ.
        </ConfirmDialog>
      )}
    </>
  );
}
