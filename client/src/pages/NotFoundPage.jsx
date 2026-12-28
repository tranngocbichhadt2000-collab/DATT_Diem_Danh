import { Link } from 'react-router';
import { buttonClass } from '../components/Button.jsx';
import { EmptyState } from '../components/States.jsx';

export function NotFoundPage() {
  return (
    <EmptyState title="Không tìm thấy trang này">
      <Link to="/" className={buttonClass({ variant: 'secondary', className: 'mt-4' })}>
        Về trang chủ
      </Link>
    </EmptyState>
  );
}
