import { X } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useBoard } from '../BoardContext';
import { noticeDuration, type Notice } from '../notices';
import styles from './Chrome.module.css';

/** The board's notices, bottom centre. Each one closes by itself after a few seconds. */
export function Notices() {
  const { notices } = useBoard();
  const items = useSyncExternalStore(notices.subscribe, notices.getSnapshot);
  return (
    <div className={styles.notices} role="status" aria-live="polite">
      {items.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} onDismiss={() => notices.dismiss(notice.id)} />
      ))}
    </div>
  );
}

function NoticeItem({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const { id } = notice;
  const duration = noticeDuration(notice);
  const { notices } = useBoard();
  useEffect(() => {
    const timer = setTimeout(() => notices.dismiss(id), duration);
    return () => clearTimeout(timer);
  }, [notices, id, duration]);

  return (
    <div className={`${styles.floating} ${styles.notice}`} data-tone={notice.tone} role={notice.tone === 'error' ? 'alert' : undefined}>
      <span className={styles.noticeText}>{notice.message}</span>
      {notice.action && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            notice.action!.run();
            onDismiss();
          }}
        >
          {notice.action.label}
        </button>
      )}
      <button type="button" className="icon-btn" aria-label="Dismiss" onClick={onDismiss}>
        <X size={14} />
      </button>
    </div>
  );
}
