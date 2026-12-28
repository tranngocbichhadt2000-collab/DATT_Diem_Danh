import { useState } from 'react';
import { Input } from '../../components/Field.jsx';
import { FormModal } from '../../components/FormModal.jsx';
import { PickerField } from '../../components/Search.jsx';
import { api } from '../../lib/api.js';

export function ClassForm({ courseClass, defaultSemester = '', onSaved, onClose }) {
  const [form, setForm] = useState({
    code: courseClass?.code ?? '',
    subject: courseClass?.subject ?? null,
    lecturer: courseClass?.lecturer ?? null,
    semester: courseClass?.semester ?? defaultSemester,
    absenceLimitPercent: courseClass?.absenceLimitPercent ?? 20,
    moveResults: false,
  });
  const change = (name, value) => setForm({ ...form, [name]: value });
  const { subject, lecturer, ...fields } = form;
  const body = {
    ...fields,
    absenceLimitPercent: Number(form.absenceLimitPercent),
    subjectId: subject?.id ?? '',
    lecturerId: lecturer?.id ?? '',
  };
  return (
    <FormModal
      title={courseClass ? `Sửa ${courseClass.code}` : 'Thêm lớp học phần'}
      refresh={['/classes']}
      save={() =>
        courseClass ? api.patch(`/classes/${courseClass.id}`, body) : api.post('/classes', body)
      }
      onSaved={onSaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Input
            label="Mã lớp học phần"
            required
            value={form.code}
            error={errors.code}
            onChange={(event) => change('code', event.target.value)}
          />
          <PickerField
            label="Môn học"
            path="/subjects"
            value={subject}
            error={errors.subjectId && 'Hãy tìm và chọn môn học'}
            describe={(item) => `${item.code} · ${item.name}`}
            onChange={(item) => change('subject', item)}
          />
          <PickerField
            label="Giảng viên"
            path="/users"
            params={{ role: 'lecturer', active: true }}
            value={lecturer}
            error={errors.lecturerId && 'Hãy tìm và chọn giảng viên'}
            valueError={errors.lecturerId}
            describe={(item) => `${item.code} · ${item.fullName}`}
            onChange={(item) => change('lecturer', item)}
          />
          <Input
            label="Học kỳ"
            required
            placeholder="2026-2027 HK1"
            value={form.semester}
            error={errors.semester}
            onChange={(event) => change('semester', event.target.value)}
          />
          <Input
            label="Ngưỡng vắng (%)"
            type="number"
            min={1}
            max={100}
            required
            hint="Vượt ngưỡng này là nguy cơ cấm thi. Cảnh báo bắt đầu từ một nửa ngưỡng."
            value={form.absenceLimitPercent}
            error={errors.absenceLimitPercent}
            onChange={(event) => change('absenceLimitPercent', event.target.value)}
          />
          {(errors.moveResults || form.moveResults) && (
            <div className="rounded-lg bg-late-soft px-4 py-3 text-late-ink">
              {errors.moveResults && <p role="alert">{errors.moveResults}</p>}
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                <input
                  type="checkbox"
                  name="moveResults"
                  className="size-5 shrink-0 accent-primary"
                  checked={form.moveResults}
                  onChange={(event) => change('moveResults', event.target.checked)}
                />
                Tôi muốn chuyển cả kết quả cũ
              </label>
            </div>
          )}
        </>
      )}
    </FormModal>
  );
}
