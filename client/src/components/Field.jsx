import { useId } from 'react';

const CONTROL =
  'w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted/70 disabled:bg-ground aria-invalid:border-absent';

function Field({ label, error, hint, children }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': note ? noteId : undefined,
      })}
      {note && (
        <p id={noteId} className={`text-sm ${error ? 'text-absent-ink' : 'text-muted'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Input({ label, error, hint, className = '', ...props }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(aria) => <input {...props} {...aria} className={`h-11 ${CONTROL} ${className}`} />}
    </Field>
  );
}

export function Textarea({ label, error, hint, ...props }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(aria) => <textarea rows={5} {...props} {...aria} className={`py-2 ${CONTROL}`} />}
    </Field>
  );
}

export function Select({ label, error, hint, children, ...props }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(aria) => (
        <select {...props} {...aria} className={`h-11 ${CONTROL}`}>
          {children}
        </select>
      )}
    </Field>
  );
}

// { fieldName: message } from the details of a rejected request.
export const fieldErrors = (error) =>
  Object.fromEntries(
    (error?.details ?? []).filter((d) => d.field).map((d) => [d.field, d.message]),
  );
