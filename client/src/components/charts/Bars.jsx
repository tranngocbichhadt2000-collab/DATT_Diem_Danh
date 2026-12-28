import { formatPercent, STATUS_LABELS } from '../../lib/format.js';
import { EmptyState } from '../States.jsx';

const FILLS = {
  present: 'bg-present',
  late: 'bg-late',
  absent: 'bg-absent',
  excused: 'bg-excused',
};

export function Bar({ rate, className = 'bg-primary' }) {
  return (
    <span className="block h-3 w-full rounded-r bg-line/60" aria-hidden>
      <span className={`block h-full rounded-r ${className}`} style={{ width: `${rate * 100}%` }} />
    </span>
  );
}

const totalOf = (counts) =>
  Object.keys(STATUS_LABELS).reduce((sum, status) => sum + counts[status], 0);

export function TotalResults({ counts }) {
  return (
    <span className="text-sm text-muted tabular-nums">
      {totalOf(counts).toLocaleString('vi-VN')} lượt điểm danh
    </span>
  );
}

// One bar divided by result. The numbers are always written out next to it.
export function StackedBar({ counts }) {
  return (
    <span className="flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden>
      {Object.keys(STATUS_LABELS)
        .filter((status) => counts[status] > 0)
        .map((status) => (
          <span key={status} className={FILLS[status]} style={{ flexGrow: counts[status] }} />
        ))}
    </span>
  );
}

export function StatusBars({ counts }) {
  const total = totalOf(counts);
  if (total === 0) return <EmptyState title="Chưa có kết quả điểm danh" />;
  return (
    <ul className="flex h-full flex-col justify-between gap-4">
      {Object.entries(STATUS_LABELS).map(([status, label]) => {
        const text = `${counts[status].toLocaleString('vi-VN')} (${formatPercent(counts[status] / total)})`;
        return (
          <li key={status} aria-label={`${label}: ${text}`} title={`${label}: ${text}`}>
            <p className="mb-1.5 flex justify-between gap-3">
              <span>{label}</span>
              <span className="text-muted tabular-nums">{text}</span>
            </p>
            <Bar rate={counts[status] / total} className={FILLS[status]} />
          </li>
        );
      })}
    </ul>
  );
}
