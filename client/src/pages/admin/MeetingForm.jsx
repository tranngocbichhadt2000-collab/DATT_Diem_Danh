import { useState } from 'react';
import { Input } from '../../components/Field.jsx';
import { FormModal } from '../../components/FormModal.jsx';
import { PickerField } from '../../components/Search.jsx';
import { api } from '../../lib/api.js';
import { formatTime, fromInputs, toDateInput } from '../../lib/format.js';

export function MeetingForm({ meeting, defaultDate, onSaved, onClose }) {
  const [courseClass, setCourseClass] = useState(null);
  const [form, setForm] = useState({
    date: meeting ? toDateInput(meeting.startAt) : defaultDate,
    start: meeting ? formatTime(meeting.startAt) : '07:00',
    end: meeting ? formatTime(meeting.endAt) : '09:00',
    room: meeting?.room ?? '',
  });
  const bind = (name) => ({
    required: true,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  const body = {
    startAt: fromInputs(form.date, form.start),
    endAt: fromInputs(form.date, form.end),
    room: form.room,
  };
  return (
    <FormModal
      title={meeting ? `Sửa buổi học ${meeting.class.code}` : 'Thêm buổi học'}
      refresh={['/meetings']}
      save={() =>
        meeting
          ? api.patch(`/meetings/${meeting.id}`, body)
          : api.post('/meetings', { ...body, classId: courseClass?.id ?? '' })
      }
      onSaved={onSaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          {!meeting && (
            <PickerField
              label="Lớp học phần"
              path="/classes"
              value={courseClass}
              error={errors.classId && 'Hãy tìm và chọn lớp học phần'}
              describe={(item) => `${item.code} · ${item.subject.name}`}
              onChange={setCourseClass}
            />
          )}
          <Input label="Ngày" type="date" {...bind('date')} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Giờ bắt đầu" type="time" error={errors.startAt} {...bind('start')} />
            <Input label="Giờ kết thúc" type="time" error={errors.endAt} {...bind('end')} />
          </div>
          <Input label="Phòng" error={errors.room} {...bind('room')} />
        </>
      )}
    </FormModal>
  );
}
