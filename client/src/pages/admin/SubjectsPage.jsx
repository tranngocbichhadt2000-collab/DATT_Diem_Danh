import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/Button.jsx';
import { DataTable, Pager } from '../../components/DataTable.jsx';
import { Input } from '../../components/Field.jsx';
import { FormModal, useAction } from '../../components/FormModal.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { RowActions } from '../../components/RowActions.jsx';
import { SearchBox } from '../../components/Search.jsx';
import { EmptyState } from '../../components/States.jsx';
import { useToast } from '../../components/Toast.jsx';
import { api } from '../../lib/api.js';
import { useList } from '../../lib/useList.js';

const PATH = '/subjects';

function SubjectForm({ subject, onSaved, onClose }) {
  const [form, setForm] = useState({
    code: subject?.code ?? '',
    name: subject?.name ?? '',
    credits: subject?.credits ?? 3,
  });
  const body = { ...form, credits: Number(form.credits) };
  const bind = (name) => ({
    required: true,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <FormModal
      title={subject ? `Sửa ${subject.code}` : 'Thêm môn học'}
      refresh={[PATH]}
      save={() => (subject ? api.patch(`${PATH}/${subject.id}`, body) : api.post(PATH, body))}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Input label="Mã môn" error={errors.code} {...bind('code')} />
          <Input label="Tên môn" error={errors.name} {...bind('name')} />
          <Input
            label="Số tín chỉ"
            type="number"
            min={1}
            max={20}
            error={errors.credits}
            {...bind('credits')}
          />
        </>
      )}
    </FormModal>
  );
}

export function SubjectsPage() {
  const toast = useToast();
  const list = useList(PATH);
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const remove = useAction({
    run: (subject) => api.delete(`${PATH}/${subject.id}`),
    refresh: [PATH],
    onDone: () => {
      close();
      toast('Đã xóa môn học');
    },
  });

  const columns = [
    { key: 'code', header: 'Mã môn', className: 'font-medium whitespace-nowrap', phone: 'title' },
    { key: 'name', header: 'Tên môn', className: 'w-full', phone: 'block' },
    { key: 'credits', header: 'Tín chỉ', align: 'right', phoneLabel: 'Tín chỉ' },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      className: 'whitespace-nowrap',
      render: (subject) => (
        <RowActions
          title={subject.name}
          code={subject.code}
          actions={[
            {
              icon: Pencil,
              label: `Sửa ${subject.code}`,
              text: 'Sửa môn học',
              onClick: () => setDialog({ type: 'form', subject }),
            },
            {
              icon: Trash2,
              label: `Xóa ${subject.code}`,
              text: 'Xóa môn học',
              onClick: () => {
                remove.reset();
                setDialog({ type: 'delete', subject });
              },
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Môn học">
        <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>
          Thêm môn học
        </Button>
      </PageHeader>
      <Card flush>
        <div className="border-b border-line p-3">
          <SearchBox
            placeholder="Tìm mã hoặc tên môn"
            value={list.filters.search}
            onChange={list.setFilter('search')}
          />
        </div>
        <DataTable
          label="Danh sách môn học"
          columns={columns}
          rows={list.rows}
          query={list.query}
          empty={<EmptyState title="Chưa có môn học nào" />}
        />
        <Pager {...list.pager} />
      </Card>
      {dialog?.type === 'form' && (
        <SubjectForm
          subject={dialog.subject}
          onClose={close}
          onSaved={() => {
            close();
            toast('Đã lưu môn học');
          }}
        />
      )}
      {dialog?.type === 'delete' && (
        <ConfirmDialog
          title={`Xóa môn ${dialog.subject.code}?`}
          confirmLabel="Xóa môn học"
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(dialog.subject)}
          onClose={close}
        >
          Môn {dialog.subject.name} sẽ bị xóa. Không thể hoàn tác.
        </ConfirmDialog>
      )}
    </>
  );
}
