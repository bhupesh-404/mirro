import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Bell, CornerDownRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { notificationApi } from '../api/endpoints';
import { queryKeys } from '../api/queryKeys';
import type { AppNotification } from '../api/types';
import { streamUrl, useEventStream } from '../api/useEventStream';
import { useCurrentUser } from '../auth/AuthProvider';
import { Dropdown } from '../ui/Dropdown';
import { timeAgo } from '../ui/format';
import styles from './Notifications.module.css';

/**
 * Bell with the unread count; the list updates live from the user's notification stream. On a board page
 * (`live={false}`) the board's own stream already carries this user's notifications (contract 5.7), so the bell
 * opens no second stream: every open stream holds one of the browser's few connections per site.
 */
export function NotificationsBell({ live = true }: { live?: boolean }) {
  const { token } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notifications = useQuery({ queryKey: queryKeys.notifications, queryFn: notificationApi.list });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
  // Refetch on every (re)open and on `resync`: notifications sent while the stream was down are not replayed.
  useEventStream(live ? streamUrl('/notifications/stream', token) : null, { notification: refresh }, refresh);
  const markRead = useMutation({ mutationFn: notificationApi.markRead, onSettled: refresh });
  const markAllRead = useMutation({ mutationFn: notificationApi.markAllRead, onSettled: refresh });

  const items = notifications.data ?? [];
  const unread = items.filter((n) => !n.read).length;

  const open = (notification: AppNotification) => {
    if (!notification.read) markRead.mutate(notification.id);
    const comment = notification.commentId ? `?comment=${notification.commentId}` : '';
    void navigate(`/board/${notification.boardId}${comment}`);
  };

  return (
    <Dropdown
      trigger={({ open: isOpen, toggle }) => (
        <button type="button" className="icon-btn" aria-label={`Notifications, ${unread} unread`} title="Notifications" aria-expanded={isOpen} onClick={toggle}>
          <Bell size={18} />
          {unread > 0 && <span className={styles.count}>{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
    >
      {(close) => (
        <div className={styles.panel}>
          <div className={styles.header}>
            <h2>Notifications</h2>
            <button type="button" className="btn btn-ghost btn-sm" disabled={unread === 0} onClick={() => markAllRead.mutate()}>
              Mark all read
            </button>
          </div>
          {notifications.isPending && <p className={styles.empty}>Loading…</p>}
          {notifications.isError && <p className={styles.empty}>Could not load notifications.</p>}
          {notifications.isSuccess && items.length === 0 && <p className={styles.empty}>You're all caught up. Mentions and replies will show here.</p>}
          <ul className={styles.list}>
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={styles.item}
                  data-unread={!n.read}
                  onClick={() => {
                    close();
                    open(n);
                  }}
                >
                  <span className={styles.icon}>{n.type === 'mention' ? <AtSign size={15} /> : <CornerDownRight size={15} />}</span>
                  <span className={styles.text}>
                    <span>
                      <strong>{n.actorName}</strong> {n.type === 'mention' ? 'mentioned you' : 'replied'} in <strong>{n.boardTitle}</strong>
                    </span>
                    {n.preview && <span className={styles.preview}>“{n.preview}”</span>}
                    <span className={styles.time}>{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dropdown>
  );
}
