import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button } from '../components/Button.jsx';
import { useNotifications } from '../components/NotificationBell.jsx';
import { Card, PageHeader } from '../components/Page.jsx';
import { EmptyState, QueryView } from '../components/States.jsx';
import { useToast } from '../components/Toast.jsx';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';

export function NotificationsPage() {
  const query = useNotifications();
  const client = useQueryClient();
  const toast = useToast();
  const mark = useMutation({
    mutationFn: (path) => api.post(`/notifications/${path}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['/notifications'] }),
  });
  return (
    <>
      <PageHeader title="Thông báo">
        {query.data?.unread > 0 && (
          <Button
            variant="secondary"
            busy={mark.isPending}
            onClick={() => mark.mutate('read-all', { onError: (error) => toast(error.message) })}
          >
            Đánh dấu đã đọc hết
          </Button>
        )}
      </PageHeader>
      <QueryView query={query}>
        {({ items }) => (
          <Card flush>
            {items.length === 0 ? (
              <EmptyState title="Chưa có thông báo nào" />
            ) : (
              <ul className="divide-y divide-line">
                {items.map(({ id, title, body, link, createdAt, read }) => (
                  <li key={id}>
                    <Link
                      to={link}
                      onClick={() => !read && mark.mutate(`${id}/read`)}
                      className="flex gap-3 px-4 py-3.5 hover:bg-ground"
                    >
                      <span
                        className={`mt-2 size-2 shrink-0 rounded-full ${read ? 'bg-transparent' : 'bg-student'}`}
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className={`block ${read ? '' : 'font-semibold'}`}>
                          {title}
                          {!read && <span className="sr-only"> (chưa đọc)</span>}
                        </span>
                        <span className="block text-muted">{body}</span>
                        <span className="mt-0.5 block text-sm text-muted tabular-nums">
                          {formatDateTime(createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </QueryView>
    </>
  );
}
