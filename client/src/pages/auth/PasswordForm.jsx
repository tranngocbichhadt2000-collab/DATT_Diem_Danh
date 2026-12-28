import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/Button.jsx';
import { fieldErrors, Input } from '../../components/Field.jsx';
import { FormError } from '../../components/Modal.jsx';
import { useAuthActions } from '../../lib/auth.js';

const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };

export function PasswordForm({ onDone }) {
  const { changePassword } = useAuthActions();
  const [form, setForm] = useState(EMPTY);
  const [mismatch, setMismatch] = useState(false);
  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setForm(EMPTY);
      onDone?.();
    },
  });
  const errors = fieldErrors(mutation.error);
  const bind = (name) => ({
    type: 'password',
    required: true,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const { repeat, ...passwords } = form;
        setMismatch(repeat !== form.newPassword);
        if (repeat === form.newPassword) mutation.mutate(passwords);
      }}
    >
      <Input
        label="Mật khẩu hiện tại"
        autoComplete="current-password"
        error={errors.currentPassword}
        {...bind('currentPassword')}
      />
      <Input
        label="Mật khẩu mới"
        autoComplete="new-password"
        hint="Ít nhất 6 ký tự"
        error={errors.newPassword}
        {...bind('newPassword')}
      />
      <Input
        label="Nhập lại mật khẩu mới"
        autoComplete="new-password"
        error={mismatch ? 'Hai mật khẩu mới không giống nhau' : undefined}
        {...bind('repeat')}
      />
      <FormError error={mutation.error} />
      <Button type="submit" busy={mutation.isPending}>
        Đổi mật khẩu
      </Button>
    </form>
  );
}
