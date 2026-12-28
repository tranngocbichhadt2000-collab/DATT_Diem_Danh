import { EllipsisVertical } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from './Button.jsx';
import { Modal } from './Modal.jsx';

// Icon buttons where there is room for them, otherwise one button that lists them in words.
// actions: [{ icon, label, text, onClick, disabled? }]
export function RowActions({ title, code, actions }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="max-sm:hidden">
        {actions.map(({ text, ...action }) => (
          <IconButton key={text} {...action} />
        ))}
      </span>
      <IconButton
        icon={EllipsisVertical}
        label={`Thao tác với ${code}`}
        aria-haspopup="dialog"
        className="sm:hidden"
        onClick={() => setOpen(true)}
      />
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <ul className="flex flex-col gap-2">
            {actions.map(({ icon, text, onClick, disabled }) => (
              <li key={text}>
                <Button
                  variant="secondary"
                  icon={icon}
                  disabled={disabled}
                  className="w-full justify-start"
                  onClick={() => {
                    setOpen(false);
                    onClick();
                  }}
                >
                  {text}
                </Button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}
