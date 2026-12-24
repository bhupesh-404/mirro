import { Link } from 'react-router';
import type { BoardSummary } from '../api/boards';
import { ROLE_LABELS, timeAgo } from '../ui/format';
import styles from './Home.module.css';

export function BoardGrid({ boards }: { boards: readonly BoardSummary[] }) {
  return (
    <ul className={styles.grid}>
      {boards.map((board) => (
        <li key={board.id}>
          <Link to={`/board/${board.id}`} className={styles.boardCard}>
            <span className={styles.thumbnail} aria-hidden />
            <span className={styles.boardInfo}>
              <strong>{board.title}</strong>
              <span className="muted">
                {ROLE_LABELS[board.role]} · edited {timeAgo(board.updatedAt)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
