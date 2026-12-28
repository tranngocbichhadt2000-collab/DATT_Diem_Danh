import { Navigate, useSearchParams } from 'react-router';
import { Button } from '../../components/Button.jsx';
import { Logo } from '../../components/Logo.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useAuthActions, useMe } from '../../lib/auth.js';
import { safeNext } from '../../lib/safeNext.js';
import { PasswordForm } from './PasswordForm.jsx';

export function ChangePasswordPage() {
  const { data: user } = useMe();
  const [params] = useSearchParams();
  const { logout } = useAuthActions();
  const toast = useToast();
  if (user === false) return <Navigate to="/login" replace />;
  if (!user?.mustChangePassword) {
    return <Navigate to={safeNext(params.get('next'))} replace state={{ signedInNow: true }} />;
  }
  return (
    <main className="mx-auto w-full max-w-sm px-5 py-12">
      <Logo size={48} />
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">Đặt mật khẩu của bạn</h1>
      <p className="mt-2 mb-6 text-muted">
        Mật khẩu được cấp chỉ dùng cho lần đầu. Hãy chọn mật khẩu riêng để tiếp tục.
      </p>
      <PasswordForm />
      <Button
        variant="ghost"
        className="mt-3 w-full"
        onClick={() => logout().catch((error) => toast(error.message))}
      >
        Đăng xuất
      </Button>
    </main>
  );
}
