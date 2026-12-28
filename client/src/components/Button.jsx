import { LoaderCircle } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-primary text-white hover:bg-primary-dark',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-ground',
  danger: 'bg-absent text-white hover:bg-absent-ink',
  ghost: 'text-muted hover:bg-line/60 hover:text-ink',
};
const SIZES = {
  sm: 'min-h-11 px-3 text-sm',
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-13 px-5 text-base',
};

export const buttonClass = ({ variant = 'primary', size = 'md', className = '' } = {}) =>
  `inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-55 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;

export function Button({ variant, size, className, busy = false, icon: Icon, children, ...props }) {
  const Mark = busy ? LoaderCircle : Icon;
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={buttonClass({ variant, size, className })}
    >
      {Mark && <Mark size={18} aria-hidden className={busy ? 'animate-spin' : ''} />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className = '', ...props }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-line/60 hover:text-ink disabled:opacity-40 ${className}`}
    >
      <Icon size={20} aria-hidden />
    </button>
  );
}
