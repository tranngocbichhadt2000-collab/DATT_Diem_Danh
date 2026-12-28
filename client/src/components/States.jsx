import { CloudOff } from 'lucide-react';
import { Button } from './Button.jsx';

export function Skeleton({ rows = 4 }) {
  return (
    <div role="status" aria-label="Đang tải" className="flex animate-pulse flex-col gap-3 py-2">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-10 rounded-lg bg-line/70" />
      ))}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <CloudOff size={28} aria-hidden className="text-muted" />
      <p>{error.message}</p>
      <Button variant="secondary" onClick={onRetry}>
        Thử lại
      </Button>
    </div>
  );
}

// Shows a query's loading and error states, then its data.
export function QueryView({ query, rows, children }) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return <Skeleton rows={rows} />;
}
