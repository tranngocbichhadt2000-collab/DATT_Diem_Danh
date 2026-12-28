import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { Button, IconButton } from './Button.jsx';

// locked: something is running that must not be walked away from.
export function Modal({ title, onClose, children, footer, wide = false, locked = false }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // A second Escape closes a dialog whatever onCancel says; this attribute stops that.
      closedby={locked ? 'none' : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      className={`text-left whitespace-normal max-h-[92dvh] w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl bg-surface shadow-xl open:flex ${wide ? 'max-w-4xl' : 'max-w-lg'}`}
    >
      <header className="flex items-center justify-between gap-4 border-b border-line py-2 pr-2 pl-5">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <IconButton icon={X} label="Đóng" disabled={locked} onClick={onClose} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      {footer && (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
          {footer}
        </footer>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onClose,
  danger = true,
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-muted">{children}</div>
      {error && <FormError error={error} />}
    </Modal>
  );
}

export function FormError({ error }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-3 rounded-lg bg-absent-soft px-3 py-2 text-sm text-absent-ink">
      {error.message}
    </p>
  );
}
