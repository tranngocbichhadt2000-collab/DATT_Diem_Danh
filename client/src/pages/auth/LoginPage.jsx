import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { Button } from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import { SchoolLogo } from '../../components/Logo.jsx';
import { FormError } from '../../components/Modal.jsx';
import { useAuthActions, useMe } from '../../lib/auth.js';
import { safeNext } from '../../lib/safeNext.js';

export function LoginPage() {
  const { data: user } = useMe();
  const [params] = useSearchParams();
  const { login } = useAuthActions();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const mutation = useMutation({ mutationFn: login });
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  // Also runs right after a successful login. The role guards take over if "next" is not theirs.
  if (user) {
    return <Navigate to={safeNext(params.get('next'))} replace state={{ signedInNow: true }} />;
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <section className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <SchoolLogo />
          <h1 className="mt-8 text-3xl font-semibold tracking-tight">Đăng nhập</h1>
          <p className="mt-2 text-muted">
            {params.get('next')?.startsWith('/checkin')
              ? 'Đăng nhập để hoàn tất điểm danh.'
              : 'Dùng tài khoản do thư ký khoa cấp.'}
          </p>
          <form
            className="mt-7 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              mutation.mutate(form);
            }}
          >
            <Input
              label="Mã số hoặc email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={form.identifier}
              onChange={set('identifier')}
            />
            <Input
              label="Mật khẩu"
              type="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={set('password')}
            />
            <FormError error={mutation.error} />
            <Button type="submit" size="lg" busy={mutation.isPending}>
              Đăng nhập
            </Button>
          </form>
          <p className="mt-6 text-sm text-muted">
            Quên mật khẩu? Liên hệ thư ký khoa để được đặt lại.
          </p>
        </div>
      </section>
      <LoginPanel />
    </main>
  );
}

// A class seen from above: seats fill in as students check in.
function LoginPanel() {
  const seats = Array.from({ length: 48 }, (_, index) => (index * 7 + 3) % 11);
  return (
    <aside className="hidden flex-col justify-between bg-primary p-12 text-white lg:flex">
      <p className="max-w-md text-3xl leading-snug font-semibold text-balance">
        Mở phiên, quét mã, có ngay danh sách lớp.
      </p>
      <div aria-hidden className="grid max-w-md grid-cols-8 gap-3">
        {seats.map((seat, index) => (
          <span
            key={index}
            className={`aspect-square rounded-lg ${seat < 8 ? 'bg-[#5fd39b]' : seat === 8 ? 'bg-late' : 'border-2 border-white/35'}`}
          />
        ))}
      </div>
      <p className="text-white/80">
        Hệ thống quản lý điểm danh sinh viên, Trường Đại học Nguyễn Tất Thành
      </p>
    </aside>
  );
}
