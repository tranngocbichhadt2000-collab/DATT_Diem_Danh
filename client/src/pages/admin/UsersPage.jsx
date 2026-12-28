import { FileUp, KeyRound, Lock, LockOpen, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Person } from '../../components/Avatar.jsx';
import { Badge } from '../../components/Badges.jsx';
import { Button } from '../../components/Button.jsx';
import { DataTable, Pager } from '../../components/DataTable.jsx';
import { Input, Select } from '../../components/Field.jsx';
import { FormModal, useAction } from '../../components/FormModal.jsx';
import { ImportDialog } from '../../components/ImportDialog.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { PasswordOnce } from '../../components/PasswordOnce.jsx';
import { RowActions } from '../../components/RowActions.jsx';
import { FilterSelect, SearchBox } from '../../components/Search.jsx';
import { EmptyState } from '../../components/States.jsx';
import { useToast } from '../../components/Toast.jsx';
import { api } from '../../lib/api.js';
import { useUser } from '../../lib/auth.js';
import { downloadBase64 } from '../../lib/download.js';
import { ROLE_LABELS } from '../../lib/format.js';
import { useList } from '../../lib/useList.js';
import { useSemesters } from '../../lib/useOverview.js';

const PATH = '/users';
const roleOptions = Object.entries(ROLE_LABELS).map(([value, label]) => (
  <option key={value} value={value}>
    {label}
  </option>
));

function UserForm({ user, onSaved, onClose }) {
  const [form, setForm] = useState({
    code: user?.code ?? '',
    fullName: user?.fullName ?? '',
    email: user?.email ?? '',
    adminClass: user?.adminClass ?? '',
    ...(!user && { role: 'student' }),
  });
  const bind = (name) => ({
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <FormModal
      title={user ? `Sửa ${user.code}` : 'Thêm tài khoản'}
      refresh={[PATH]}
      save={() => (user ? api.patch(`${PATH}/${user.id}`, form) : api.post(PATH, form))}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          {!user && (
            <Select label="Vai trò" {...bind('role')}>
              {roleOptions}
            </Select>
          )}
          <Input label="Mã số" required error={errors.code} {...bind('code')} />
          <Input label="Họ tên" required error={errors.fullName} {...bind('fullName')} />
          <Input label="Email" type="email" required error={errors.email} {...bind('email')} />
          <Input
            label="Lớp hành chính"
            hint="Chỉ cần cho sinh viên"
            error={errors.adminClass}
            {...bind('adminClass')}
          />
        </>
      )}
    </FormModal>
  );
}

export function UsersPage() {
  const me = useUser();
  const toast = useToast();
  const [params] = useSearchParams();
  const asked = params.get('role');
  const list = useList(PATH, {
    role: asked in ROLE_LABELS ? asked : '',
    semester: params.get('semester') ?? '',
  });
  const semesters = useSemesters().data?.items ?? [];
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const setActive = useAction({
    run: ({ user, active }) => api.patch(`${PATH}/${user.id}`, { active }),
    refresh: [PATH],
    onDone: (_, { active }) => {
      close();
      toast(active ? 'Đã mở khóa tài khoản' : 'Đã khóa tài khoản');
    },
  });
  const reset = useAction({
    run: (user) => api.post(`${PATH}/${user.id}/reset-password`),
    refresh: [PATH],
    onDone: ({ initialPassword }, user) =>
      setDialog({ type: 'password', code: user.code, password: initialPassword }),
  });
  const open = (type, user) => {
    setActive.reset();
    reset.reset();
    setDialog({ type, user });
  };

  const columns = [
    {
      key: 'person',
      header: 'Họ tên',
      className: 'sm:min-w-44 @4xl:whitespace-nowrap',
      phone: 'title',
      render: (user) => <Person name={user.fullName}>{user.code}</Person>,
    },
    { key: 'email', header: 'Email', className: 'w-full text-muted', wide: true },
    {
      key: 'role',
      header: 'Vai trò',
      className: 'whitespace-nowrap',
      render: (user) => ROLE_LABELS[user.role],
    },
    { key: 'adminClass', header: 'Lớp', className: 'whitespace-nowrap' },
    {
      key: 'active',
      header: 'Tình trạng',
      render: (user) =>
        user.active ? <Badge>Đang dùng</Badge> : <Badge tone="absent">Đã khóa</Badge>,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      className: 'whitespace-nowrap',
      render: (user) => (
        <RowActions
          title={user.fullName}
          code={user.code}
          actions={[
            {
              icon: Pencil,
              label: `Sửa ${user.code}`,
              text: 'Sửa thông tin',
              onClick: () => open('form', user),
            },
            {
              icon: KeyRound,
              label: `Đặt lại mật khẩu ${user.code}`,
              text: 'Đặt lại mật khẩu',
              disabled: user.id === me.id,
              onClick: () => open('reset', user),
            },
            {
              icon: user.active ? Lock : LockOpen,
              label: `${user.active ? 'Khóa' : 'Mở khóa'} ${user.code}`,
              text: user.active ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
              disabled: user.id === me.id,
              onClick: () =>
                user.active
                  ? open('lock', user)
                  : setActive.mutate(
                      { user, active: true },
                      { onError: (error) => toast(error.message) },
                    ),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Tài khoản">
        <Button variant="secondary" icon={FileUp} onClick={() => open('import')}>
          Nhập từ Excel
        </Button>
        <Button icon={Plus} onClick={() => open('form')}>
          Thêm tài khoản
        </Button>
      </PageHeader>
      <Card flush>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <SearchBox
            placeholder="Tìm mã số, họ tên, email"
            value={list.filters.search}
            onChange={list.setFilter('search')}
          />
          <FilterSelect
            label="Lọc theo vai trò"
            value={list.filters.role}
            onChange={list.setFilter('role')}
          >
            <option value="">Mọi vai trò</option>
            {roleOptions}
          </FilterSelect>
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
          label="Danh sách tài khoản"
          columns={columns}
          rows={list.rows}
          query={list.query}
          empty={<EmptyState title="Không có tài khoản nào khớp">Thử từ khóa ngắn hơn.</EmptyState>}
        />
        <Pager {...list.pager} />
      </Card>

      {dialog?.type === 'form' && (
        <UserForm
          user={dialog.user}
          onClose={close}
          onSaved={({ user, initialPassword }) => {
            if (initialPassword)
              setDialog({ type: 'password', code: user.code, password: initialPassword });
            else close();
            toast('Đã lưu tài khoản');
          }}
        />
      )}
      {dialog?.type === 'import' && (
        <ImportDialog
          title="Nhập tài khoản"
          path="/users/import"
          refresh={[PATH]}
          hint="Dùng cho sinh viên và giảng viên, tối đa 300 người mỗi file. Sau khi nhập, trình duyệt tải về file mật khẩu lần đầu. File này chỉ có một lần."
          renderSummary={({ toCreate }) => (
            <p className="rounded-lg bg-present-soft px-4 py-3 font-semibold text-present-ink">
              {toCreate} tài khoản mới
            </p>
          )}
          onClose={close}
          onDone={({ createdCount, passwordFile }) => {
            downloadBase64(passwordFile, 'mat-khau-lan-dau.xlsx');
            close();
            toast(`Đã tạo ${createdCount} tài khoản và tải file mật khẩu`);
          }}
        />
      )}
      {dialog?.type === 'password' && (
        <PasswordOnce code={dialog.code} password={dialog.password} onClose={close} />
      )}
      {dialog?.type === 'lock' && (
        <ConfirmDialog
          title={`Khóa tài khoản ${dialog.user.code}?`}
          confirmLabel="Khóa tài khoản"
          busy={setActive.isPending}
          error={setActive.error}
          onConfirm={() => setActive.mutate({ user: dialog.user, active: false })}
          onClose={close}
        >
          {dialog.user.fullName} sẽ bị đăng xuất ngay và không đăng nhập được nữa. Dữ liệu điểm danh
          vẫn được giữ.
        </ConfirmDialog>
      )}
      {dialog?.type === 'reset' && (
        <ConfirmDialog
          title={`Đặt lại mật khẩu ${dialog.user.code}?`}
          confirmLabel="Đặt lại mật khẩu"
          danger={false}
          busy={reset.isPending}
          error={reset.error}
          onConfirm={() => reset.mutate(dialog.user)}
          onClose={close}
        >
          Mật khẩu cũ và các phiên đăng nhập hiện tại của {dialog.user.fullName} sẽ hết hiệu lực.
        </ConfirmDialog>
      )}
    </>
  );
}
