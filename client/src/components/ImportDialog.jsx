import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.js';
import { Button, buttonClass } from './Button.jsx';
import { FormError, Modal } from './Modal.jsx';
import { Skeleton } from './States.jsx';

// Template, file, preview, confirm. renderSummary(plan) says what a valid file will do.
export function ImportDialog({ title, path, refresh, hint, renderSummary, onDone, onClose }) {
  const client = useQueryClient();
  const [file, setFile] = useState(null);
  const preview = useMutation({ mutationFn: (chosen) => api.upload(`${path}/preview`, chosen) });
  const confirm = useMutation({
    mutationFn: () => api.upload(`${path}/confirm`, file),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: refresh });
      onDone(result);
    },
  });
  // The data may have changed since the preview; the refusal then carries an up-to-date plan.
  const outdated = confirm.error?.code === 'IMPORT_INVALID';
  const plan = outdated ? confirm.error.details : preview.data;
  const badRows = plan?.rows.filter(({ errors }) => errors.length > 0) ?? [];

  function choose(event) {
    const [chosen] = event.target.files;
    // Cleared so that picking the same file again, after fixing it, is noticed.
    event.target.value = '';
    if (!chosen) return;
    setFile(chosen);
    confirm.reset();
    preview.mutate(chosen);
  }

  return (
    <Modal
      wide
      locked={confirm.isPending}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" disabled={confirm.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button
            disabled={!plan?.canConfirm}
            busy={confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            Xác nhận nhập
          </Button>
        </>
      }
    >
      <p className="text-muted">{hint}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a href={`/api${path}/template`} download className={buttonClass({ variant: 'secondary' })}>
          <Download size={18} aria-hidden />
          Tải file mẫu
        </a>
        <label
          className={`${buttonClass({ variant: file ? 'secondary' : 'primary' })} cursor-pointer has-disabled:cursor-default has-disabled:opacity-55 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-student`}
        >
          <FileSpreadsheet size={18} aria-hidden />
          <span>{file ? 'Chọn file khác' : 'Chọn file Excel'}</span>
          <input
            type="file"
            aria-label="Chọn file Excel"
            accept=".xlsx"
            disabled={confirm.isPending}
            className="sr-only"
            onChange={choose}
          />
        </label>
        {file && <span className="min-w-0 text-sm break-all text-muted">{file.name}</span>}
      </div>

      <div className="mt-5">
        {preview.isPending && <Skeleton rows={3} />}
        <FormError error={preview.error ?? (outdated ? null : confirm.error)} />
        {!preview.isPending && badRows.length > 0 && (
          <BadRows rows={badRows} total={plan.rows.length} />
        )}
        {!preview.isPending && plan?.canConfirm && renderSummary(plan)}
      </div>
    </Modal>
  );
}

function BadRows({ rows, total }) {
  return (
    <section>
      <h3 className="font-semibold text-absent-ink">
        {rows.length} trong {total} dòng cần sửa
      </h3>
      <p className="mt-1 text-sm text-muted">
        Sửa trong Excel, lưu lại rồi chọn lại file. Chưa có gì được nhập.
      </p>
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
        {rows.map(({ rowNumber, label, errors }) => (
          <li key={rowNumber} className="grid gap-x-4 px-3 py-2 sm:grid-cols-[6rem_10rem_1fr]">
            <span className="font-medium tabular-nums">Dòng {rowNumber}</span>
            <span className="break-words text-muted">{label}</span>
            <span className="text-absent-ink">
              {errors.map((error) => (
                <span key={error} className="block">
                  {error}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
