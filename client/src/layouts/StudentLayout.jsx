import { CalendarDays, History, House, ScanLine, User } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { Logo } from '../components/Logo.jsx';
import { NotificationBell } from '../components/NotificationBell.jsx';

const ITEMS = [
  { to: '/student', label: 'Trang chủ', icon: House, end: true },
  { to: '/student/timetable', label: 'Lịch học', icon: CalendarDays },
  { to: '/checkin', label: 'Điểm danh', icon: ScanLine, main: true },
  { to: '/student/history', label: 'Lịch sử', icon: History },
  { to: '/student/profile', label: 'Tôi', icon: User },
];

export function StudentLayout() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl">
      <header className="flex h-14 items-center justify-between pr-2 pl-4">
        <span className="flex items-center gap-2 font-semibold">
          <Logo size={32} />
          Điểm danh
        </span>
        <NotificationBell to="/student/notifications" />
      </header>
      <main className="px-4 pt-2 pb-28">
        <Outlet />
      </main>
      <nav
        aria-label="Điều hướng chính"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-5">
          {ITEMS.map(({ to, label, icon: Icon, end, main }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className="group flex h-16 flex-col items-center justify-end gap-1 pb-2 text-xs font-medium text-muted aria-[current=page]:text-primary"
              >
                {main ? (
                  <span className="-mt-7 flex size-13 items-center justify-center rounded-full bg-primary text-white ring-4 ring-surface group-active:bg-primary-dark">
                    <Icon size={26} aria-hidden />
                  </span>
                ) : (
                  <Icon size={22} aria-hidden />
                )}
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
