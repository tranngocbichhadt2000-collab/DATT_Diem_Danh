import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CircleAlert,
  CircleCheckBig,
  ClockAlert,
  LoaderCircle,
  ScanLine,
  WifiOff,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Button, buttonClass } from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import { canScan, QrScanner } from '../../components/QrScanner.jsx';
import { api } from '../../lib/api.js';
import {
  formatDateTime,
  formatTime,
  STATUS_LABELS,
  toDateInput,
  todayInput,
} from '../../lib/format.js';

const LOCKED_SECONDS = 60;
const ASK_LECTURER = 'Nếu bạn đang có mặt trong lớp, hãy báo giảng viên để được sửa kết quả.';

const FAILURES = {
  CODE_INVALID: {
    title: 'Mã không đúng hoặc đã đổi',
    text: 'Mã đổi sau mỗi 20 giây. Hãy dùng mã đang hiện trên màn hình.',
    again: true,
  },
  CODE_AMBIGUOUS: {
    title: 'Hãy quét QR để chọn đúng lớp',
    text: 'Mã này đang trùng với một lớp khác. Quét QR, hoặc chờ mã đổi rồi nhập lại.',
    again: true,
  },
  NOT_ENROLLED: {
    title: 'Bạn không có tên trong lớp này',
    text: 'Kiểm tra lại lịch học, hoặc liên hệ thư ký khoa nếu danh sách lớp bị thiếu.',
  },
  SESSION_CLOSED: { title: 'Phiên điểm danh đã đóng', text: ASK_LECTURER },
  DEVICE_USED: {
    title: 'Thiết bị này đã điểm danh cho sinh viên khác',
    text: `Mỗi thiết bị chỉ điểm danh cho một người trong một buổi. ${ASK_LECTURER}`,
  },
};

function describeSuccess({ status, checkedAt, alreadyCheckedIn }) {
  if (status === 'absent' || status === 'excused') {
    return {
      tone: 'warning',
      title: `Giảng viên đã ghi bạn: ${STATUS_LABELS[status]}`,
      text: ASK_LECTURER,
    };
  }
  const late = status === 'late';
  const time = checkedAt && formatTime(checkedAt);
  if (alreadyCheckedIn) {
    const when =
      time && (toDateInput(checkedAt) === todayInput() ? time : formatDateTime(checkedAt));
    return {
      tone: late ? 'warning' : 'success',
      title: when ? `Bạn đã điểm danh lúc ${when}` : 'Bạn đã được điểm danh',
      text: `Kết quả: ${STATUS_LABELS[status]}`,
    };
  }
  return late
    ? { tone: 'warning', title: 'Đã điểm danh, tính muộn', text: `Lúc ${time}` }
    : { tone: 'success', title: 'Điểm danh thành công', text: `Lúc ${time}` };
}

const TONES = {
  success: { icon: CircleCheckBig, className: 'bg-present-soft text-present-ink' },
  warning: { icon: ClockAlert, className: 'bg-late-soft text-late-ink' },
  failure: { icon: CircleAlert, className: 'bg-absent-soft text-absent-ink' },
  offline: { icon: WifiOff, className: 'bg-excused-soft text-excused-ink' },
};

function Outcome({ tone, title, text, children }) {
  const { icon: Icon, className } = TONES[tone];
  return (
    <div role="status" className={`rounded-xl px-5 py-8 text-center ${className}`}>
      <Icon size={72} strokeWidth={1.75} aria-hidden className="mx-auto" />
      <h1 className="mt-4 text-2xl font-semibold text-balance">{title}</h1>
      {children}
      <p className="mt-2 tabular-nums">{text}</p>
    </div>
  );
}

const HOME = (
  <Link to="/student" className={buttonClass({ size: 'lg', className: 'w-full' })}>
    Về trang chủ
  </Link>
);

const HISTORY = (
  <Link
    to="/student/history"
    className={buttonClass({ variant: 'secondary', size: 'lg', className: 'w-full' })}
  >
    Xem lịch sử
  </Link>
);

export function CheckinPage() {
  const [params] = useSearchParams();
  const { key, state } = useLocation();
  const [sessionId, token] = [params.get('s'), params.get('t')];
  return (
    <Checkin
      key={key}
      link={sessionId && token ? { sessionId, token } : null}
      signedInNow={Boolean(state?.signedInNow)}
    />
  );
}

function Checkin({ link, signedInNow }) {
  const client = useQueryClient();
  const { mutateAsync } = useMutation({ mutationFn: (given) => api.post('/checkin', given) });
  // Kept here and not read from useMutation, which loses a request started while mounting twice.
  const [state, setState] = useState(link ? { phase: 'sending' } : { phase: 'ready' });

  const send = async (given) => {
    setState({ phase: 'sending' });
    try {
      const result = await mutateAsync(given);
      setState({ phase: 'done', result });
    } catch (error) {
      setState({ phase: 'failed', error, given });
    }
    // Also after a failure: the check-in may have been saved and only its answer lost.
    for (const key of ['/meetings', '/me', '/notifications']) {
      client.invalidateQueries({ queryKey: [key] });
    }
  };

  const started = useRef(false);
  const sendLink = useEffectEvent(() => send(link));
  useEffect(() => {
    if (!link || started.current) return;
    started.current = true;
    sendLink();
  }, [link]);

  if (state.phase === 'sending') {
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-24 text-center">
        <LoaderCircle size={56} aria-hidden className="animate-spin text-primary" />
        <p className="text-xl font-semibold">Đang điểm danh…</p>
      </div>
    );
  }
  if (state.phase === 'done') {
    const { result } = state;
    return (
      <div className="flex flex-col gap-4">
        <Outcome {...describeSuccess(result)}>
          <p className="mt-3 text-lg font-semibold">{result.subjectName}</p>
          <p>{result.className}</p>
        </Outcome>
        {HOME}
        {HISTORY}
      </div>
    );
  }
  if (state.phase === 'failed') {
    return <Failure {...state} signedInNow={signedInNow && state.given === link} onSend={send} />;
  }
  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Điểm danh</h1>
      <p className="mb-5 text-muted">
        {canScan()
          ? 'Quét mã QR trên màn hình lớp học, hoặc nhập mã 6 chữ số bên dưới mã QR.'
          : 'Mở ứng dụng Camera của điện thoại và quét mã trên màn hình lớp học, hoặc nhập mã 6 chữ số.'}
      </p>
      <Entry onSend={send} />
    </>
  );
}

function Failure({ error, given, signedInNow, onSend }) {
  if (error.code === 'TOO_MANY_ATTEMPTS') return <Locked onSend={onSend} />;
  const known = FAILURES[error.code];
  if (known) {
    const { title, text } =
      signedInNow && error.code === 'CODE_INVALID'
        ? {
            title: 'Bạn đã đăng nhập',
            text: 'Mã đã đổi trong lúc bạn đăng nhập. Hãy quét lại mã trên màn hình.',
          }
        : known;
    return (
      <div className="flex flex-col gap-5">
        <Outcome tone={known.again ? 'warning' : 'failure'} title={title} text={text} />
        {known.again ? <Entry onSend={onSend} /> : HOME}
      </div>
    );
  }
  // Without an answer nobody here knows whether it was saved. Sending the same code again is safe.
  const unknown = error.code === 'NETWORK' || error.status >= 500;
  return (
    <div className="flex flex-col gap-4">
      <Outcome
        tone={unknown ? 'offline' : 'failure'}
        title={unknown ? 'Chưa nhận được kết quả' : 'Chưa điểm danh được'}
        text={
          unknown
            ? 'Có thể bạn đã được điểm danh. Kiểm tra Wi-Fi rồi bấm Thử lại để biết chắc.'
            : error.message
        }
      />
      <Button size="lg" onClick={() => onSend(given)}>
        Thử lại
      </Button>
      {unknown && HISTORY}
    </div>
  );
}

function Locked({ onSend }) {
  const [left, setLeft] = useState(LOCKED_SECONDS);
  useEffect(() => {
    const timer = setInterval(() => setLeft((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex flex-col gap-5">
      <Outcome
        tone="failure"
        title="Bạn đã nhập sai quá nhiều lần"
        text={left > 0 ? `Thử lại sau ${left} giây` : 'Bạn có thể thử lại.'}
      />
      {left === 0 && <Entry onSend={onSend} />}
    </div>
  );
}

function Entry({ onSend }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  if (scanning) return <QrScanner onScan={onSend} onClose={() => setScanning(false)} />;
  return (
    <div className="flex flex-col gap-5">
      {canScan() && (
        <Button size="lg" icon={ScanLine} onClick={() => setScanning(true)}>
          Quét mã QR
        </Button>
      )}
      <form
        noValidate
        className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.length === 6) onSend({ code });
          else setError('Hãy nhập đủ 6 chữ số');
        }}
      >
        <Input
          label="Mã 6 chữ số"
          inputMode="numeric"
          autoComplete="off"
          name="code"
          error={error ?? undefined}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
            setError(null);
          }}
          className="h-16 text-center text-3xl font-semibold tracking-[0.3em] tabular-nums"
        />
        <Button type="submit" size="lg" variant={canScan() ? 'secondary' : 'primary'}>
          Điểm danh
        </Button>
      </form>
    </div>
  );
}
