import { LEVEL_LABELS, STATUS_LABELS } from '../lib/format.js';

const TONES = {
  present: 'bg-present-soft text-present-ink',
  late: 'bg-late-soft text-late-ink',
  absent: 'bg-absent-soft text-absent-ink',
  excused: 'bg-excused-soft text-excused-ink',
  neutral: 'bg-line/70 text-muted',
  active: 'bg-primary-soft text-primary',
};

export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-sm font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status, fallback = 'Chưa điểm danh' }) {
  return <Badge tone={status ?? 'neutral'}>{STATUS_LABELS[status] ?? fallback}</Badge>;
}

const DOTS = {
  present: 'bg-present',
  late: 'bg-late',
  absent: 'bg-absent',
  excused: 'bg-excused',
};

// How many meetings, or students, have each result. counts: { present, late, absent, excused }
export function StatusCounts({ counts, className = '' }) {
  return (
    <dl className={`grid grid-cols-4 gap-2 ${className}`}>
      {Object.entries(STATUS_LABELS).map(([status, label]) => (
        <div key={status} className="min-w-0">
          <dt className="flex items-center gap-1.5 text-sm whitespace-nowrap text-muted">
            <span className={`size-2 shrink-0 rounded-full ${DOTS[status]}`} aria-hidden />
            {label}
          </dt>
          <dd className="mt-0.5 text-lg leading-tight font-semibold tabular-nums">
            {counts[status]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const PHASES = {
  upcoming: <Badge>Sắp diễn ra</Badge>,
  running: <Badge tone="active">Đang diễn ra</Badge>,
  ended: <Badge>Đã kết thúc</Badge>,
};
export function PhaseBadge({ meeting, now }) {
  if (now < Date.parse(meeting.startAt)) return PHASES.upcoming;
  return now < Date.parse(meeting.endAt) ? PHASES.running : PHASES.ended;
}

const LEVEL_TONES = { ok: 'neutral', warning: 'late', exceeded: 'absent' };
export function LevelBadge({ level }) {
  return <Badge tone={LEVEL_TONES[level]}>{LEVEL_LABELS[level]}</Badge>;
}
