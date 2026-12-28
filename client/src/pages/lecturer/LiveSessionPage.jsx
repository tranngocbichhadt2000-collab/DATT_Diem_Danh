import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Maximize, Minimize, WifiOff } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Person } from '../../components/Avatar.jsx';
import { StatusBadge } from '../../components/Badges.jsx';
import { Button, buttonClass, IconButton } from '../../components/Button.jsx';
import { Bar } from '../../components/charts/Bars.jsx';
import { useAction } from '../../components/FormModal.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { StatRow } from '../../components/Page.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { api } from '../../lib/api.js';
import { baseOptions, checkinUrl } from '../../lib/checkinUrl.js';
import { formatTime, STATUS_LABELS, toDateInput } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import { ReopenDialog } from './MeetingActions.jsx';

const POLL_MS = 3000;
// It can be reopened from another device, and this page may be the one on the projector.
const CLOSED_POLL_MS = 5000;
// The server accepts a code for one more slot, so it may stay up while the next one arrives.
const GRACE_MS = 1500;

function useLive(id) {
  return useQuery({
    queryKey: ['/sessions', id, 'live'],
    queryFn: () => api.get(`/sessions/${id}/live`),
    refetchIntervalInBackground: true,
    refetchInterval: ({ state: { data, dataUpdatedAt } }) => {
      if (data?.status === 'closed') return CLOSED_POLL_MS;
      const slotLeft = dataUpdatedAt + (data?.refreshInMs ?? 0) - Date.now();
      return slotLeft > 0 ? Math.min(POLL_MS, slotLeft + 50) : POLL_MS;
    },
  });
}

export function LiveSessionPage() {
  const { id } = useParams();
  const query = useLive(id);
  return (
    <QueryView query={query}>
      {(live) => <Live live={live} receivedAt={query.dataUpdatedAt} offline={query.isError} />}
    </QueryView>
  );
}

function FullScreenButton() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const update = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return (
    <IconButton
      icon={active ? Minimize : Maximize}
      label={active ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
      onClick={() =>
        active ? document.exitFullscreen() : document.documentElement.requestFullscreen()
      }
    />
  );
}

const clock = (ms) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

function Live({ live, receivedAt, offline }) {
  const now = useNow(250);
  const client = useQueryClient();
  const [dialog, setDialog] = useState(null);
  const isOpen = live.status === 'open';
  const { present, late, total } = live.counts;
  const missing = live.students.filter(({ status }) => !status).length;
  const elapsed = Math.max(0, now - receivedAt);
  const slotLeft = (live.refreshInMs ?? 0) - elapsed;

  const refresh = () => {
    setDialog(null);
    client.invalidateQueries({ queryKey: ['/reports'] });
  };
  const close = useAction({
    run: () => api.post(`/sessions/${live.id}/close`),
    refresh: ['/sessions', live.id],
    onDone: refresh,
  });

  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-2 pr-4 pl-2">
        <Link
          to={`/lecturer/classes/${live.class.id}?tab=meetings`}
          aria-label="Về lớp học phần"
          title="Về lớp học phần"
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink"
        >
          <ArrowLeft size={20} aria-hidden />
        </Link>
        <div className="min-w-0 flex-1 leading-tight max-sm:basis-3/4">
          <h1 className="text-lg font-semibold">{live.subject.name}</h1>
          <p className="text-muted">
            {live.class.code} · Phòng {live.meeting.room}
          </p>
        </div>
        {offline && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-lg bg-late-soft px-3 py-2 font-medium text-late-ink"
          >
            <WifiOff size={18} aria-hidden />
            <span>Đang kết nối lại…</span>
          </p>
        )}
        {isOpen && (
          <>
            <p className="text-muted max-sm:mr-auto max-sm:pl-3">
              Còn{' '}
              <span className="text-lg font-semibold text-ink tabular-nums">
                {clock(live.remainingMs - elapsed)}
              </span>
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                close.reset();
                setDialog('close');
              }}
            >
              Đóng điểm danh
            </Button>
          </>
        )}
        <FullScreenButton />
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,26vw)]">
        {isOpen ? (
          <Codes live={live} slotLeft={slotLeft} />
        ) : (
          <Closed live={live} now={now} onReopen={() => setDialog('reopen')} />
        )}
        <aside className="flex min-h-0 flex-col border-t border-line lg:border-t-0 lg:border-l">
          <div className="border-b border-line px-5 py-4">
            <p className="text-5xl font-semibold tabular-nums">{`${present + late} / ${total}`}</p>
            <p className="mt-1 mb-3 text-muted">sinh viên đã điểm danh</p>
            <Bar rate={total > 0 ? (present + late) / total : 0} className="bg-present" />
          </div>
          <Arrivals students={live.students} />
        </aside>
      </div>

      {dialog === 'close' && (
        <ConfirmDialog
          title="Đóng điểm danh?"
          confirmLabel="Đóng điểm danh"
          busy={close.isPending}
          error={close.error}
          onConfirm={() => close.mutate()}
          onClose={() => setDialog(null)}
        >
          {missing > 0
            ? `${missing} sinh viên chưa điểm danh sẽ bị tính vắng.`
            : 'Tất cả sinh viên đã điểm danh.'}{' '}
          Trong hôm nay bạn vẫn có thể mở lại.
        </ConfirmDialog>
      )}
      {dialog === 'reopen' && (
        <ReopenDialog sessionId={live.id} onSaved={refresh} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

const ADDRESS_KEY = 'checkin-address';

function Codes({ live, slotLeft }) {
  const [picked, setPicked] = useState(() => localStorage.getItem(ADDRESS_KEY));
  const network = useQuery({
    queryKey: ['/network-addresses'],
    queryFn: () => api.get('/network-addresses'),
  });
  const { origin } = window.location;
  const options = baseOptions({ origin, publicUrl: '', addresses: [], ...network.data });
  const base = options.includes(picked) ? picked : options[0];
  const fresh = slotLeft > -GRACE_MS && !network.isPending;
  const unreachable = network.isFetched && /\/\/(localhost|127\.)/.test(base);
  return (
    <section
      aria-label="Mã điểm danh"
      className="flex min-h-0 flex-col items-center justify-center gap-[1.5dvh] px-4 py-[1.5dvh] text-center"
    >
      <div className="flex size-[min(62dvh,86vw)] items-center justify-center bg-white lg:size-[min(62dvh,56vw)]">
        {fresh ? (
          <QRCodeSVG
            value={checkinUrl(base, live.id, live.token)}
            aria-label="Mã QR điểm danh"
            role="img"
            marginSize={2}
            className="size-full"
          />
        ) : (
          <p className="rounded-xl border border-dashed border-line-strong px-8 py-6 text-lg text-muted">
            Đang chờ mã mới…
          </p>
        )}
      </div>
      {fresh && (
        <div>
          <p className="text-[clamp(3rem,min(10dvh,18vw),8rem)] leading-none font-bold whitespace-nowrap tracking-wide tabular-nums">
            {`${live.code.slice(0, 3)} ${live.code.slice(3)}`}
          </p>
          <p className="mt-[1dvh] text-muted tabular-nums">
            Đổi sau {Math.max(0, Math.ceil(slotLeft / 1000))}s
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-x-2 text-lg">
        <span>Quét mã, hoặc mở</span>
        {options.length > 1 ? (
          <select
            aria-label="Địa chỉ cho điện thoại"
            value={base}
            onChange={(event) => {
              setPicked(event.target.value);
              localStorage.setItem(ADDRESS_KEY, event.target.value);
            }}
            className="h-11 rounded-lg border border-line-strong bg-surface px-2 font-semibold"
          >
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <strong className="font-semibold break-all">{base}</strong>
        )}
        <span>rồi nhập mã</span>
      </div>
      {unreachable && (
        <p className="text-late-ink">
          Máy này chưa vào mạng nào, nên điện thoại chưa mở được địa chỉ trên. Hãy nối Wi-Fi.
        </p>
      )}
    </section>
  );
}

function Closed({ live, now, onReopen }) {
  return (
    <section className="flex flex-col items-center justify-center gap-6 px-5 py-8 text-center">
      <div>
        <h2 className="text-3xl font-semibold">Đã đóng điểm danh</h2>
        {live.closedAt && <p className="mt-1 text-muted">Đóng lúc {formatTime(live.closedAt)}</p>}
      </div>
      <div className="w-full max-w-2xl">
        <StatRow
          items={Object.entries(STATUS_LABELS).map(([status, label]) => ({
            label,
            value: live.counts[status],
          }))}
        />
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {toDateInput(live.meeting.startAt) === toDateInput(now) && (
          <Button variant="secondary" onClick={onReopen}>
            Mở lại
          </Button>
        )}
        <Link to={`/lecturer/meetings/${live.meeting.id}/records`} className={buttonClass()}>
          Sửa kết quả
        </Link>
      </div>
    </section>
  );
}

function Arrivals({ students }) {
  const arrived = students.filter(({ status }) => status === 'present' || status === 'late');
  if (arrived.length === 0) return <EmptyState title="Chưa có ai điểm danh" />;
  // Newest first. Those the lecturer marked by hand have no time and go last.
  arrived.sort((a, b) => (Date.parse(b.checkedAt) || 0) - (Date.parse(a.checkedAt) || 0));
  return (
    <ul
      aria-label="Đã điểm danh"
      tabIndex={0}
      className="min-h-0 flex-1 divide-y divide-line overflow-y-auto"
    >
      {arrived.map(({ id, code, fullName, status, checkedAt }) => (
        <li key={id} className="flex items-center justify-between gap-3 px-5 py-2.5">
          <Person name={fullName}>
            {code} · {checkedAt ? formatTime(checkedAt) : 'Giảng viên xác nhận'}
          </Person>
          {status === 'late' && <StatusBadge status="late" />}
        </li>
      ))}
    </ul>
  );
}
