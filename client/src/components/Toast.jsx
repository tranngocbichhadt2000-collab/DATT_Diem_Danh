import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const box = useRef(null);
  const show = useCallback((text) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), 4000);
  }, []);
  // Shown again for each message, which puts it above any dialog that is open by now.
  useEffect(() => {
    if (!message) return undefined;
    const element = box.current;
    element.showPopover?.();
    return () => element.hidePopover?.();
  }, [message]);
  return (
    <ToastContext value={show}>
      {children}
      <div
        ref={box}
        role="status"
        popover="manual"
        className="pointer-events-none fixed inset-x-0 top-auto bottom-24 m-0 flex w-full justify-center bg-transparent px-4 lg:bottom-6"
      >
        {message && (
          <p className="rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg">{message}</p>
        )}
      </div>
    </ToastContext>
  );
}
