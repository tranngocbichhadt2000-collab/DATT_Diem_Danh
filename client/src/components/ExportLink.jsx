import { Download } from 'lucide-react';
import { buttonClass } from './Button.jsx';

export function ExportLink({ path }) {
  return (
    <a href={`/api${path}`} download className={buttonClass({ variant: 'secondary' })}>
      <Download size={18} aria-hidden />
      Xuất Excel
    </a>
  );
}
