import { formatShortDate, STATUS_LABELS } from '../lib/format.js';

// Each status has its own shape, so the strip also reads without colour.
const SHAPES = {
  present: <rect x="0" y="0" width="8" height="20" rx="2" className="fill-present" />,
  late: <rect x="0" y="9" width="8" height="11" rx="2" className="fill-late" />,
  absent: (
    <>
      <rect
        x="0.75"
        y="0.75"
        width="6.5"
        height="18.5"
        rx="1.5"
        className="fill-absent-soft stroke-absent"
        strokeWidth="1.5"
      />
      <path d="M2.5 7.5l3 5m0-5l-3 5" className="stroke-absent" strokeWidth="1.3" fill="none" />
    </>
  ),
  excused: <rect x="0" y="8.5" width="8" height="3" rx="1.5" className="fill-excused" />,
  none: <circle cx="4" cy="10" r="1.25" className="fill-line-strong" />,
};
const STEP = 11;

function summaryOf(cells) {
  const parts = Object.entries(STATUS_LABELS).map(([status, label]) => {
    const count = cells.filter((cell) => cell.status === status).length;
    return count > 0 && `${count} ${label.toLowerCase()}`;
  });
  return parts.filter(Boolean).join(', ') || 'chưa có buổi nào được điểm danh';
}

// cells: [{ key, startAt, status | null }], one per meeting in date order.
export function AttendanceStrip({ cells, large = false }) {
  const scale = large ? 1.6 : 1;
  const width = Math.max(cells.length * STEP - 3, 8);
  return (
    <svg
      role="img"
      aria-label={`Chuyên cần: ${summaryOf(cells)}`}
      viewBox={`0 0 ${width} 20`}
      style={{ width: width * scale, maxWidth: '100%' }}
      className={`block ${large ? 'h-8' : 'h-5'}`}
      preserveAspectRatio="xMinYMid meet"
    >
      {cells.map(({ key, startAt, status }, index) => (
        <g key={key} transform={`translate(${index * STEP} 0)`}>
          <title>{`${formatShortDate(startAt)}: ${STATUS_LABELS[status] ?? 'Chưa điểm danh'}`}</title>
          <rect width="8" height="20" fill="transparent" />
          {SHAPES[status ?? 'none']}
        </g>
      ))}
    </svg>
  );
}

export function StripLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      {Object.entries(STATUS_LABELS).map(([status, label]) => (
        <li key={status} className="flex items-center gap-1.5">
          <svg viewBox="0 0 8 20" className="h-4 w-1.5" aria-hidden>
            {SHAPES[status]}
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}
