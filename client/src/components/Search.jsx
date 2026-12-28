import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { api, query } from '../lib/api.js';
import { useDebounced } from '../lib/useList.js';
import { Button } from './Button.jsx';
import { Input } from './Field.jsx';

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative min-w-0 flex-1 basis-full sm:max-w-xs sm:basis-0">
      <Search size={18} aria-hidden className="absolute top-3 left-3 text-muted" />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className="h-11 w-full rounded-lg border border-line-strong bg-surface pr-3 pl-10 placeholder:text-muted/80"
      />
    </div>
  );
}

export function FilterSelect({ label, value, onChange, children }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={onChange}
      className="h-11 max-w-full rounded-lg border border-line-strong bg-surface px-3"
    >
      {children}
    </select>
  );
}

// Finds one record by typing part of its name or code.
export function SearchPicker({ label, path, params, describe, onPick, ...input }) {
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const results = useQuery({
    queryKey: [path, 'picker', params, search],
    queryFn: () => api.get(path + query({ ...params, search, pageSize: 6 })),
    enabled: search !== '',
  });
  const items = search && text.trim() ? results.data?.items : undefined;
  return (
    <div>
      <Input
        label={label}
        type="search"
        autoComplete="off"
        {...input}
        value={text}
        error={input.error ?? results.error?.message}
        onChange={(event) => setText(event.target.value)}
      />
      {items && (
        <ul className="mt-1 overflow-hidden rounded-lg border border-line">
          {items.length === 0 && (
            <li className="px-3 py-2.5 text-sm text-muted">Không có kết quả</li>
          )}
          {items.map((item) => (
            <li key={item.id} className="border-b border-line last:border-0">
              <button
                type="button"
                className="min-h-11 w-full px-3 py-2 text-left hover:bg-ground"
                onClick={() => {
                  setText('');
                  onPick(item);
                }}
              >
                {describe(item)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// A SearchPicker that remembers its choice, for use as a form field. valueError is about the choice
// itself, error about having made none.
export function PickerField({ value, onChange, describe, label, valueError, ...picker }) {
  if (!value)
    return <SearchPicker {...picker} label={label} describe={describe} onPick={onChange} />;
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-line-strong py-1 pr-1 pl-3">
        <span className="min-w-0">{describe(value)}</span>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
          Đổi
        </Button>
      </div>
      {valueError && <p className="mt-1.5 text-sm text-absent-ink">{valueError}</p>}
    </div>
  );
}
