import { ClipboardPen, MonitorPlay, QrCode, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge } from '../../components/Badges.jsx';
import { Button, buttonClass } from '../../components/Button.jsx';
import { api } from '../../lib/api.js';
import { useUser } from '../../lib/auth.js';
import { toDateInput } from '../../lib/format.js';
import { MinutesDialog } from './MinutesDialog.jsx';

const LINK = buttonClass({ variant: 'secondary' });

// The server refuses to reopen a session on another day.
export const canReopen = ({ user, meeting: { startAt, session }, now }) =>
  user.role === 'lecturer' &&
  session?.status === 'closed' &&
  toDateInput(startAt) === toDateInput(now);

export function ReopenButton({ sessionId, disabled }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        icon={RotateCcw}
        disabled={disabled}
        title={disabled ? 'Hãy lưu hoặc bỏ thay đổi trước' : undefined}
        onClick={() => setOpen(true)}
      >
        Mở lại điểm danh
      </Button>
      {open && (
        <ReopenDialog
          sessionId={sessionId}
          onSaved={() => navigate(`/lecturer/sessions/${sessionId}`)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function ReopenDialog({ sessionId, onSaved, onClose }) {
  return (
    <MinutesDialog
      title="Mở lại điểm danh"
      submitLabel="Mở lại"
      fields={[{ name: 'durationMinutes', label: 'Mở trong (phút)', initial: 5, min: 1 }]}
      save={(body) => api.post(`/sessions/${sessionId}/reopen`, body)}
      refresh={['/sessions', sessionId]}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

// What a lecturer, or an admin, can do with a meeting right now.
export function MeetingActions({ meeting, now, onOpen }) {
  const { id, startAt, endAt, status, session } = meeting;
  const user = useUser();
  const isLecturer = user.role === 'lecturer';
  if (status === 'cancelled') return <Badge>Đã hủy</Badge>;
  if (session?.status === 'open') {
    if (!isLecturer) return <Badge tone="present">Đang điểm danh</Badge>;
    return (
      <Link to={`/lecturer/sessions/${session.id}`} className={buttonClass()}>
        <MonitorPlay size={18} aria-hidden />
        Xem màn hình
      </Link>
    );
  }
  const records = `/${user.role}/meetings/${id}/records`;
  if (session) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {canReopen({ user, meeting, now }) && <ReopenButton sessionId={session.id} />}
        <Link to={records} className={LINK}>
          Xem kết quả
        </Link>
      </div>
    );
  }
  const ended = Date.parse(endAt) <= now;
  const canOpen = isLecturer && onOpen && toDateInput(startAt) === toDateInput(now);
  if (!ended && !canOpen) return <span className="text-sm text-muted">Sắp tới</span>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ended && (
        <Link to={records} className={LINK}>
          <ClipboardPen size={18} aria-hidden />
          Điểm danh bù
        </Link>
      )}
      {canOpen && (
        <Button icon={QrCode} onClick={() => onOpen(meeting)}>
          Mở điểm danh
        </Button>
      )}
    </div>
  );
}

export function OpenSessionDialog({ meeting, onClose }) {
  const navigate = useNavigate();
  return (
    <MinutesDialog
      title="Mở điểm danh"
      submitLabel="Bắt đầu"
      fields={[
        {
          name: 'durationMinutes',
          label: 'Mở trong (phút)',
          hint: 'Hết giờ hệ thống tự đóng. Bạn có thể đóng sớm hơn.',
          initial: 15,
          min: 1,
        },
        {
          name: 'lateAfterMinutes',
          label: 'Tính muộn sau (phút)',
          hint: 'Tính từ lúc mở điểm danh.',
          initial: 10,
          min: 0,
        },
      ]}
      save={(body) => api.post(`/meetings/${meeting.id}/session`, body)}
      refresh={['/reports']}
      onSaved={({ session }) => navigate(`/lecturer/sessions/${session.id}`)}
      onClose={onClose}
    />
  );
}
