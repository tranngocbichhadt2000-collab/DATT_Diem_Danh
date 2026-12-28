import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { NavLink } from 'react-router';
import { api } from '../lib/api.js';

export const useNotifications = () =>
  useQuery({
    queryKey: ['/notifications'],
    queryFn: () => api.get('/notifications'),
    refetchInterval: 30_000,
  });

export function NotificationBell({ to }) {
  const unread = useNotifications().data?.unread ?? 0;
  return (
    <NavLink
      to={to}
      aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
      title="Thông báo"
      className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink aria-[current=page]:text-primary"
    >
      <Bell size={22} aria-hidden />
      {unread > 0 && (
        <span className="absolute top-1 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-absent px-1 text-xs font-semibold text-white tabular-nums ring-2 ring-ground">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </NavLink>
  );
}
