import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router';
import { Person } from '../../components/Avatar.jsx';
import { StatusCounts } from '../../components/Badges.jsx';
import { Button, IconButton } from '../../components/Button.jsx';
import { ConfirmDialog, FormError, Modal } from '../../components/Modal.jsx';
import { Card, PageHeader } from '../../components/Page.jsx';
import { SearchBox } from '../../components/Search.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { useToast } from '../../components/Toast.jsx';
import { api } from '../../lib/api.js';
import { useUser } from '../../lib/auth.js';
import {
  formatDate,
  formatDateTime,
  formatTime,
  formatTimeRange,
  METHOD_LABELS,
  STATUS_LABELS,
  weekdayLabel,
} from '../../lib/format.js';
import { normalizeSearch } from '../../lib/text.js';
import { useNow } from '../../lib/useNow.js';
import { canReopen, ReopenButton } from './MeetingActions.jsx';

const TONES = {
  present: 'has-checked:border-present has-checked:bg-present-soft has-checked:text-present-ink',
  late: 'has-checked:border-late has-checked:bg-late-soft has-checked:text-late-ink',
  absent: 'has-checked:border-absent has-checked:bg-absent-soft has-checked:text-absent-ink',
  excused: 'has-checked:border-excused has-checked:bg-excused-soft has-checked:text-excused-ink',
};

const MAX_CONFLICTS = 5;

const describeChange = ({ by, from, to }) =>
  `${by.fullName} đổi ${STATUS_LABELS[from] ?? 'Chưa điểm danh'} thành ${STATUS_LABELS[to]}`;

export function RecordsPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ['/records', id],
    queryFn: () => api.get(`/meetings/${id}/records`),
    // Fresh rows only on request or after a save; never while someone is typing.
    refetchOnWindowFocus: false,
  });
  return (
    <QueryView query={query} rows={8}>
      {(page) => <Records key={id} meetingId={id} page={page} />}
    </QueryView>
  );
}

function Records({ meetingId, page }) {
  const client = useQueryClient();
  const toast = useToast();
  const user = useUser();
  const now = useNow(30_000);
  const [edits, setEdits] = useState({});
  const [conflicts, setConflicts] = useState([]);
  const [history, setHistory] = useState(null);
  const [search, setSearch] = useState('');
  const isMakeUp = !page.session;

  const rows = page.students.map((row) => {
    const chosen = { status: row.status, note: row.note, ...edits[row.student.id] };
    return {
      ...row,
      chosen,
      changed: chosen.status !== row.status || chosen.note.trim() !== row.note,
    };
  });
  const changed = rows.filter((row) => row.changed);
  const words = normalizeSearch(search).split(/\s+/);
  const shown = rows.filter(({ student }) => {
    const text = normalizeSearch(`${student.code} ${student.fullName}`);
    return words.every((word) => text.includes(word));
  });
  const ready = isMakeUp
    ? rows.length > 0 && rows.every(({ chosen }) => chosen.status)
    : changed.length > 0 && changed.every(({ chosen }) => chosen.status);

  const save = useMutation({
    mutationFn: (sent) =>
      api.put(`/meetings/${meetingId}/records`, {
        entries: sent.map(({ student, status, chosen, version }) => ({
          studentId: student.id,
          from: status,
          status: chosen.status,
          note: chosen.note.trim(),
          version,
        })),
      }),
    onMutate: () => setConflicts([]),
    onSuccess: (body) => {
      client.setQueryData(['/records', meetingId], body);
      client.invalidateQueries({ queryKey: ['/reports'] });
      setEdits({});
      toast('Đã lưu kết quả');
    },
    onError: (error, sent) => {
      if (error.code !== 'EDIT_CONFLICT' || !error.details?.students) return;
      const before = new Map(sent.map((row) => [row.student.id, row]));
      setConflicts(
        error.details.students.filter(({ student, status, version }) => {
          const old = before.get(student.id);
          return old && (old.version !== version || old.status !== status);
        }),
      );
      client.setQueryData(['/records', meetingId], error.details);
      // A choice that was undone would otherwise count as a change to the newer result.
      setEdits((current) =>
        Object.fromEntries(Object.entries(current).filter(([studentId]) => before.has(studentId))),
      );
    },
  });

  const unsaved = Object.keys(edits).length > 0 && changed.length > 0;
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const leaving = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && currentLocation.pathname !== nextLocation.pathname,
  );

  const counts = Object.fromEntries(
    Object.keys(STATUS_LABELS).map((status) => [
      status,
      rows.filter(({ chosen }) => chosen.status === status).length,
    ]),
  );
  const meeting = { ...page.meeting, session: page.session };

  const edit = (studentId, change) =>
    setEdits((current) => ({ ...current, [studentId]: { ...current[studentId], ...change } }));

  return (
    <>
      <Link
        to={`${user.role === 'admin' ? '/admin/reports' : '/lecturer'}/classes/${page.class.id}?tab=meetings`}
        className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-muted hover:text-ink"
      >
        <ArrowLeft size={18} aria-hidden />
        {page.class.code}
      </Link>
      <PageHeader
        title={isMakeUp ? 'Điểm danh bù' : 'Kết quả điểm danh'}
        note={`${page.subject.name} · ${weekdayLabel(page.meeting.startAt)}, ${formatDate(page.meeting.startAt)} · ${formatTimeRange(page.meeting.startAt, page.meeting.endAt)}`}
      >
        {canReopen({ user, meeting, now }) && (
          <ReopenButton sessionId={page.session.id} disabled={unsaved} />
        )}
        {isMakeUp && rows.length > 0 && (
          <Button
            variant="secondary"
            onClick={() =>
              setEdits((current) =>
                Object.fromEntries(
                  rows.map(({ student }) => [
                    student.id,
                    { ...current[student.id], status: 'present' },
                  ]),
                ),
              )
            }
          >
            Tất cả có mặt
          </Button>
        )}
      </PageHeader>
      {page.session?.status === 'open' && (
        <p className="mb-4 rounded-lg bg-late-soft px-4 py-3 text-late-ink">
          Buổi này đang mở điểm danh, kết quả còn thay đổi.
        </p>
      )}
      {conflicts.length > 0 && (
        <div role="alert" className="mb-4 rounded-lg bg-late-soft px-4 py-3 text-late-ink">
          <p className="font-medium">
            Chưa lưu được vì kết quả vừa thay đổi. Lựa chọn của bạn vẫn còn bên dưới, hãy xem lại
            rồi lưu lần nữa.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {conflicts.slice(0, MAX_CONFLICTS).map(({ student, status, history: changes }) => {
              const last = changes.at(-1);
              return (
                <li key={student.id}>
                  {student.fullName}:{' '}
                  {last
                    ? `${describeChange(last)} lúc ${formatTime(last.at)}`
                    : `kết quả mới là ${STATUS_LABELS[status] ?? 'Chưa điểm danh'}`}
                </li>
              );
            })}
            {conflicts.length > MAX_CONFLICTS && (
              <li>và {conflicts.length - MAX_CONFLICTS} sinh viên khác</li>
            )}
          </ul>
        </div>
      )}
      <Card flush>
        {rows.length === 0 ? (
          <EmptyState title="Lớp chưa có sinh viên" />
        ) : (
          <>
            <StatusCounts counts={counts} className="border-b border-line px-4 py-3 sm:pr-[40%]" />
            <div className="flex border-b border-line p-3">
              <SearchBox
                placeholder="Tìm mã số hoặc họ tên"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {shown.length === 0 && <EmptyState title="Không có sinh viên nào khớp" />}
            <fieldset disabled={save.isPending} className="min-w-0">
              <ul className="@container divide-y divide-line">
                {shown.map((row) => (
                  <Row
                    key={row.student.id}
                    row={row}
                    highlight={row.changed && !isMakeUp}
                    onEdit={(change) => edit(row.student.id, change)}
                    onHistory={() => setHistory(row)}
                  />
                ))}
              </ul>
            </fieldset>
          </>
        )}
      </Card>
      <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-ground px-4 py-3 lg:-mx-8 lg:px-8">
        {save.isError && save.error.code !== 'EDIT_CONFLICT' && <FormError error={save.error} />}
        {isMakeUp && !ready && (
          <p className="text-sm text-muted">Chọn kết quả cho mọi sinh viên để lưu.</p>
        )}
        {!isMakeUp && changed.length > 0 && (
          <Button variant="secondary" disabled={save.isPending} onClick={() => setEdits({})}>
            Bỏ thay đổi
          </Button>
        )}
        <Button
          busy={save.isPending}
          disabled={!ready}
          onClick={() => save.mutate(isMakeUp ? rows : changed)}
        >
          {isMakeUp
            ? 'Lưu điểm danh bù'
            : changed.length > 0
              ? `Lưu ${changed.length} thay đổi`
              : 'Chưa có thay đổi'}
        </Button>
      </div>
      {leaving.state === 'blocked' && (
        <ConfirmDialog
          title="Rời trang khi chưa lưu?"
          confirmLabel="Rời trang"
          onConfirm={() => leaving.proceed()}
          onClose={() => leaving.reset()}
        >
          Những kết quả bạn vừa chọn sẽ mất.
        </ConfirmDialog>
      )}
      {history && (
        <Modal title={`Lịch sử sửa: ${history.student.fullName}`} onClose={() => setHistory(null)}>
          <ol className="flex flex-col gap-3">
            {history.history.toReversed().map((change) => (
              <li key={change.at}>
                <p>{describeChange(change)}</p>
                <p className="text-sm text-muted">
                  {formatDateTime(change.at)}
                  {change.note && ` · ${change.note}`}
                </p>
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </>
  );
}

function Row({ row, highlight, onEdit, onHistory }) {
  const { student, chosen, method, checkedAt, history } = row;
  const source = [METHOD_LABELS[method], checkedAt && `lúc ${formatTime(checkedAt)}`].filter(
    Boolean,
  );
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-4 gap-y-2.5 px-4 py-3 [grid-template-areas:'who_past'_'choice_choice'_'note_note'] @2xl:grid-cols-[23rem_minmax(0,1fr)_2.75rem] @2xl:[grid-template-areas:'who_who_past'_'choice_note_note'] @4xl:grid-cols-[minmax(0,1fr)_23rem_minmax(0,15rem)_2.75rem] @4xl:[grid-template-areas:'who_choice_note_past'] ${highlight ? 'bg-primary-soft/60' : ''}`}
    >
      <div className="[grid-area:who]">
        <Person name={student.fullName}>
          {[student.code, student.adminClass, source.join(' ')].filter(Boolean).join(' · ')}
        </Person>
      </div>
      <div
        role="radiogroup"
        aria-label={`Kết quả của ${student.fullName}`}
        className="grid grid-cols-4 gap-1.5 [grid-area:choice]"
      >
        {Object.entries(STATUS_LABELS).map(([status, label]) => (
          <label
            key={status}
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line px-2 text-sm whitespace-nowrap text-muted has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-student sm:px-3 ${TONES[status]}`}
          >
            <input
              type="radio"
              name={`status-${student.id}`}
              className="sr-only"
              checked={chosen.status === status}
              onChange={() => onEdit({ status })}
            />
            {label}
          </label>
        ))}
      </div>
      <input
        aria-label={`Ghi chú cho ${student.fullName}`}
        name={`note-${student.id}`}
        placeholder="Ghi chú"
        maxLength={300}
        value={chosen.note}
        onChange={(event) => onEdit({ note: event.target.value })}
        className="h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-base [grid-area:note] placeholder:text-muted/70"
      />
      {history.length > 0 && (
        <IconButton
          icon={History}
          label={`Lịch sử sửa của ${student.fullName}`}
          className="[grid-area:past]"
          onClick={onHistory}
        />
      )}
    </li>
  );
}
