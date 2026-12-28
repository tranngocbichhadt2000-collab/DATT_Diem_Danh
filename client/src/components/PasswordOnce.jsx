import { Copy } from 'lucide-react';
import { Button } from './Button.jsx';
import { Modal } from './Modal.jsx';
import { useToast } from './Toast.jsx';

export function PasswordOnce({ code, password, onClose }) {
  const toast = useToast();
  // Browsers offer the clipboard only over HTTPS or on localhost.
  const canCopy = Boolean(navigator.clipboard);
  return (
    <Modal
      title={`Mật khẩu của ${code}`}
      onClose={onClose}
      footer={<Button onClick={onClose}>Đã lưu lại</Button>}
    >
      <p className="text-muted">
        Gửi mật khẩu này cho người dùng. Nó chỉ hiện một lần và phải được đổi khi đăng nhập lần đầu.
      </p>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-ground px-4 py-3">
        <code className="text-xl font-semibold tracking-wider select-all">{password}</code>
        {canCopy && (
          <Button
            variant="secondary"
            size="sm"
            icon={Copy}
            onClick={() =>
              navigator.clipboard.writeText(password).then(
                () => toast('Đã chép mật khẩu'),
                () => toast('Không chép được, hãy chọn và chép tay'),
              )
            }
          >
            Chép
          </Button>
        )}
      </div>
    </Modal>
  );
}
