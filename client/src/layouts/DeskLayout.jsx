import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  GraduationCap,
  House,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { Suspense, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar.jsx';
import { IconButton } from '../components/Button.jsx';
import { Logo } from '../components/Logo.jsx';
import { NotificationBell } from '../components/NotificationBell.jsx';
import { Skeleton } from '../components/States.jsx';
import { useUser } from '../lib/auth.js';
import { ROLE_LABELS } from '../lib/format.js';

const NAV = {
  lecturer: [
    { to: '/lecturer', label: 'Trang chủ', icon: House, end: true },
    { to: '/lecturer/classes', label: 'Lớp của tôi', icon: GraduationCap },
    { to: '/lecturer/stats', label: 'Thống kê', icon: ChartColumn },
  ],
  admin: [
    { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard, end: true },
    { heading: 'Danh mục' },
    { to: '/admin/users', label: 'Tài khoản', icon: Users },
    { to: '/admin/subjects', label: 'Môn học', icon: BookOpen },
    { to: '/admin/classes', label: 'Lớp học phần', icon: GraduationCap },
    { to: '/admin/timetable', label: 'Thời khóa biểu', icon: CalendarDays },
    { heading: 'Điểm danh' },
    { to: '/admin/attendance', label: 'Dữ liệu điểm danh', icon: ClipboardCheck },
    { to: '/admin/reports', label: 'Báo cáo', icon: ChartColumn },
  ],
};
const ROLE_DOTS = { lecturer: 'bg-lecturer', admin: 'bg-admin' };

function Sidebar({ role, bell, onNavigate }) {
  const user = useUser();
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col px-3 py-4">
      <div className="flex items-center gap-2.5 px-2">
        <Logo />
        <div className="flex-1 leading-tight">
          <p className="font-semibold">Điểm danh</p>
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <span className={`size-2 rounded-full ${ROLE_DOTS[role]}`} aria-hidden />
            {ROLE_LABELS[role]}
          </p>
        </div>
        {bell}
      </div>
      <nav aria-label="Điều hướng chính" className="mt-6 flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {NAV[role].map(({ to, label, icon: Icon, end, heading }) =>
            heading ? (
              <li key={heading} className="px-3 pt-4 pb-1 text-sm text-muted">
                {heading}
              </li>
            ) : (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] text-muted hover:bg-line/50 aria-[current=page]:bg-line/80 aria-[current=page]:font-medium aria-[current=page]:text-ink"
                >
                  <Icon size={18} aria-hidden />
                  {label}
                </NavLink>
              </li>
            ),
          )}
        </ul>
      </nav>
      <div className="flex items-center gap-1 border-t border-line pt-3">
        <NavLink
          to={`/${role}/profile`}
          onClick={onNavigate}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 leading-tight hover:bg-line/50"
        >
          <Avatar name={user.fullName} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{user.fullName}</span>
            <span className="block text-sm text-muted">{user.code}</span>
          </span>
        </NavLink>
        <IconButton
          icon={LogOut}
          label="Đăng xuất"
          onClick={() => {
            onNavigate?.();
            navigate('/logout');
          }}
        />
      </div>
    </div>
  );
}

export function DeskLayout({ role }) {
  const [open, setOpen] = useState(false);
  // Only students and lecturers are sent notifications.
  const bell = role === 'lecturer' && <NotificationBell to="/lecturer/notifications" />;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface lg:block">
        <Sidebar role={role} bell={bell} />
      </aside>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface pr-4 pl-1.5 lg:hidden">
        <IconButton icon={Menu} label="Mở menu" onClick={() => setOpen(true)} />
        <Logo size={32} />
        <span className="flex-1 font-semibold">Điểm danh</span>
        {bell}
      </header>
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden">
          <button
            type="button"
            aria-label="Đóng menu"
            className="absolute inset-0 bg-ink/45"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 bg-surface shadow-xl">
            <IconButton
              icon={X}
              label="Đóng"
              className="absolute top-3 right-2"
              onClick={() => setOpen(false)}
            />
            <Sidebar role={role} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-7xl min-w-0 px-4 py-6 lg:px-8">
        <Suspense fallback={<Skeleton rows={6} />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
