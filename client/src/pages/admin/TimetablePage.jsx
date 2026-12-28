import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarX, FileUp, Pencil, Plus, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Badge } from '../../components/Badges.jsx';
import { Button, IconButton } from '../../components/Button.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { useAction } from '../../components/FormModal.jsx';
import { ImportDialog } from '../../components/ImportDialog.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { PageHeader } from '../../components/Page.jsx';
import { PickerField } from '../../components/Search.jsx';
import { EmptyState, QueryView } from '../../components/States.jsx';
import { useToast } from '../../components/Toast.jsx';
import { MeetingBlock, WeekGrid, WeekSwitcher } from '../../components/WeekView.jsx';
import { api, query } from '../../lib/api.js';
import {
  addDays,
  dateOrToday,
  formatDate,
  formatTimeRange,
  startOfWeek,
} from '../../lib/format.js';
import { MeetingForm } from './MeetingForm.jsx';

const KEPT_LABELS = {
  past: 'buổi đã qua',
  attended: 'buổi đã điểm danh',
  cancelled: 'buổi đã hủy',
  edited: 'buổi đã sửa tay',
};

const CHANGES = [
  {
    key: 'code',
    header: 'Lớp học phần',
    className: 'w-full font-medium whitespace-nowrap',
    phone: 'title',
  },
  { key: 'toReplace', header: 'Đang có', align: 'right', phoneLabel: 'Đang có' },
  { key: 'toCreate', header: 'Lịch mới', align: 'right', phoneLabel: 'Lịch mới' },
  {
    key: 'change',
    header: 'Thay đổi',
    align: 'right',
    className: 'whitespace-nowrap',
    phone: 'end',
    render: ({ toCreate, toReplace }) => {
      const more = toCreate - toReplace;
      if (more < 0) return <Badge tone="late">Bớt {-more}</Badge>;
      return more > 0 ? `Thêm ${more}` : <span className="text-muted">Giữ số buổi</span>;
    },
  },
];

function TimetableSummary({ plan }) {
  const kept = Object.entries(KEPT_LABELS)
    .map(([reason, label]) => [plan.kept.filter((item) => item.reason === reason).length, label])
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`);
  const fewer = plan.classes.some(({ toCreate, toReplace }) => toCreate < toReplace);
  return (
    <div className="flex flex-col gap-4">
      <div
        className={`rounded-lg px-4 py-3 ${fewer ? 'bg-late-soft text-late-ink' : 'bg-present-soft text-present-ink'}`}
      >
        <p className="font-semibold">{plan.toCreate} buổi mới</p>
        {plan.toReplace > 0 && <p>Thay {plan.toReplace} buổi sắp tới</p>}
        {kept.length > 0 && <p>Giữ nguyên {kept.join(', ')}</p>}
      </div>
      {fewer && (
        <div role="alert">
          <p className="font-semibold text-late-ink">Lịch mới ít buổi hơn lịch cũ</p>
          <p className="text-sm text-muted">
            Xem các lớp bị bớt buổi bên dưới. Nếu không chủ ý, hãy kiểm tra lại ngày kết thúc trong
            file.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-line">
        <DataTable
          label="Thay đổi theo lớp"
          columns={CHANGES}
          rows={plan.classes}
          rowKey={({ code }) => code}
        />
      </div>
    </div>
  );
}

function MeetingActions({ meeting, onEdit, onCancel, onRestore }) {
  if (meeting.session) {
    return (
      <p className="mt-1 font-medium text-present-ink">
        {meeting.session.status === 'open' ? 'Đang điểm danh' : 'Đã điểm danh'}
      </p>
    );
  }
  const { code } = meeting.class;
  return (
    <div className="-mb-1.5 -ml-2.5 flex">
      <IconButton icon={Pencil} label={`Sửa buổi ${code}`} onClick={onEdit} />
      {meeting.status === 'cancelled' ? (
        <IconButton icon={RotateCcw} label={`Khôi phục buổi ${code}`} onClick={onRestore} />
      ) : (
        <IconButton icon={CalendarX} label={`Hủy buổi ${code}`} onClick={onCancel} />
      )}
    </div>
  );
}

export function TimetablePage() {
  const [params, setParams] = useSearchParams();
  const date = dateOrToday(params.get('date'));
  const monday = startOfWeek(date);
  const toast = useToast();
  const [courseClass, setCourseClass] = useState(null);
  // The overview links straight to the import.
  const [dialog, setDialog] = useState(params.has('import') ? { type: 'import' } : null);
  const close = () => setDialog(null);
  const range = { from: monday, to: addDays(monday, 6), classId: courseClass?.id };
  const meetings = useQuery({
    queryKey: ['/meetings', range],
    queryFn: async () => (await api.get(`/meetings${query(range)}`)).items,
    placeholderData: keepPreviousData,
  });
  const setStatus = useAction({
    run: ({ meeting, status }) => api.patch(`/meetings/${meeting.id}`, { status }),
    refresh: ['/meetings'],
    onDone: (_, { status }) => {
      close();
      toast(status === 'cancelled' ? 'Đã hủy buổi học' : 'Đã khôi phục buổi học');
    },
  });

  return (
    <>
      <PageHeader title="Thời khóa biểu">
        <Button variant="secondary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>
          Thêm buổi học
        </Button>
        <Button icon={FileUp} onClick={() => setDialog({ type: 'import' })}>
          Nhập từ Excel
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <WeekSwitcher date={date} onChange={(next) => setParams({ date: next })} />
        <div className="w-full sm:w-80">
          <PickerField
            label="Lọc theo lớp học phần"
            placeholder="Gõ mã lớp hoặc tên môn"
            path="/classes"
            value={courseClass}
            describe={(item) => `${item.code} · ${item.subject.name}`}
            onChange={setCourseClass}
          />
        </div>
      </div>
      <QueryView query={meetings} rows={6}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Tuần này không có buổi học nào" />
          ) : (
            <WeekGrid
              date={date}
              meetings={items}
              renderMeeting={(meeting) => (
                <MeetingBlock meeting={meeting}>
                  <p className="text-muted">{meeting.lecturer.fullName}</p>
                  <MeetingActions
                    meeting={meeting}
                    onEdit={() => setDialog({ type: 'form', meeting })}
                    onCancel={() => {
                      setStatus.reset();
                      setDialog({ type: 'cancel', meeting });
                    }}
                    onRestore={() =>
                      setStatus.mutate(
                        { meeting, status: 'scheduled' },
                        { onError: (error) => toast(error.message) },
                      )
                    }
                  />
                </MeetingBlock>
              )}
            />
          )
        }
      </QueryView>

      {dialog?.type === 'form' && (
        <MeetingForm
          meeting={dialog.meeting}
          defaultDate={date}
          onClose={close}
          onSaved={() => {
            close();
            toast('Đã lưu buổi học');
          }}
        />
      )}
      {dialog?.type === 'cancel' && (
        <ConfirmDialog
          title="Hủy buổi học này?"
          confirmLabel="Hủy buổi học"
          busy={setStatus.isPending}
          error={setStatus.error}
          onConfirm={() => setStatus.mutate({ meeting: dialog.meeting, status: 'cancelled' })}
          onClose={close}
        >
          {dialog.meeting.subject.name} ({dialog.meeting.class.code}),{' '}
          {formatTimeRange(dialog.meeting.startAt, dialog.meeting.endAt)} ngày{' '}
          {formatDate(dialog.meeting.startAt)}. Buổi đã hủy không tính vào tỉ lệ vắng.
        </ConfirmDialog>
      )}
      {dialog?.type === 'import' && (
        <ImportDialog
          title="Nhập thời khóa biểu"
          path="/timetable"
          refresh={['/meetings']}
          hint="Mỗi dòng là một buổi học lặp lại hằng tuần. Các buổi sắp tới của lớp có trong file sẽ được thay bằng lịch mới. File làm một lớp mất hết buổi sắp tới sẽ bị từ chối."
          renderSummary={(plan) => <TimetableSummary plan={plan} />}
          onClose={close}
          onDone={({ created }) => {
            close();
            toast(`Đã nhập ${created} buổi học`);
          }}
        />
      )}
    </>
  );
}
