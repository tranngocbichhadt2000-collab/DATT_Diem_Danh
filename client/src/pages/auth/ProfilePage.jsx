import { LogOut } from 'lucide-react';
import { Button } from '../../components/Button.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useAuthActions, useUser } from '../../lib/auth.js';
import { ROLE_LABELS } from '../../lib/format.js';
import { PasswordForm } from './PasswordForm.jsx';

export function ProfilePage() {
  const user = useUser();
  const { logout } = useAuthActions();
  const toast = useToast();
  const facts = [
    ['Mã số', user.code],
    ['Email', user.email],
    ['Vai trò', ROLE_LABELS[user.role]],
    ...(user.adminClass ? [['Lớp hành chính', user.adminClass]] : []),
  ];
  return (
    <>
      <PageHeader title={user.fullName}>
        <Button
          variant="secondary"
          icon={LogOut}
          onClick={() => logout().catch((error) => toast(error.message))}
        >
          Đăng xuất tài khoản
        </Button>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Thông tin tài khoản">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Đổi mật khẩu">
          <PasswordForm onDone={() => toast('Đã đổi mật khẩu')} />
        </Card>
      </div>
    </>
  );
}
