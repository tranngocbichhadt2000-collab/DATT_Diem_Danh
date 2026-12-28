import { useState } from 'react';
import { Button } from '../../components/Button.jsx';
import { Textarea } from '../../components/Field.jsx';
import { useAction } from '../../components/FormModal.jsx';
import { FormError, Modal } from '../../components/Modal.jsx';
import { SearchPicker } from '../../components/Search.jsx';
import { api } from '../../lib/api.js';

const GROUPS = [
  ['added', 'Đã thêm', 'text-present-ink'],
  ['alreadyIn', 'Đã có trong lớp', 'text-muted'],
  ['notFound', 'Không tìm thấy', 'text-absent-ink'],
];

export function AddStudentsDialog({ courseClass, onClose }) {
  const [text, setText] = useState('');
  const codes = text.split(/[\s,;]+/).filter(Boolean);
  const add = useAction({
    run: (list) => api.post(`/classes/${courseClass.id}/students`, { codes: list }),
    refresh: ['/classes'],
    onDone: () => setText(''),
  });
  return (
    <Modal
      title={`Thêm sinh viên vào ${courseClass.code}`}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Xong
        </Button>
      }
    >
      <SearchPicker
        label="Tìm theo tên hoặc mã số"
        path="/users"
        params={{ role: 'student' }}
        describe={(student) => `${student.code} · ${student.fullName}`}
        onPick={(student) => add.mutate([student.code])}
      />
      <div className="my-5 border-t border-line" />
      <Textarea
        label="Dán danh sách mã số"
        hint="Cách nhau bằng dấu phẩy, khoảng trắng hoặc xuống dòng. Chép thẳng một cột từ Excel cũng được."
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        className="mt-3"
        disabled={codes.length === 0}
        busy={add.isPending}
        onClick={() => add.mutate(codes)}
      >
        Thêm vào lớp
      </Button>
      <FormError error={add.error} />
      {add.data && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-1 rounded-lg bg-ground px-3 py-2 text-sm"
        >
          {GROUPS.filter(([key]) => add.data[key].length > 0).map(([key, label, tone]) => (
            <p key={key} className={tone}>
              {label}: {add.data[key].join(', ')}
            </p>
          ))}
        </div>
      )}
    </Modal>
  );
}
