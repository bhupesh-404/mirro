import { History, MessageSquare, Share2, Sparkles, type LucideIcon } from 'lucide-react';
import type { Dispatch } from 'react';
import { NotificationsBell } from '../../notifications/NotificationsBell';
import { Logo } from '../../ui/Logo';
import { useBoard } from '../BoardContext';
import type { BoardUiAction, PanelId } from '../boardUi';
import type { ConnectionState } from '../sync/connectionState';
import { AvatarStack } from './AvatarStack';
import styles from './Chrome.module.css';
import { ConnectionBadge } from './ConnectionBadge';
import { ExportMenu } from './ExportMenu';

const PANELS: Array<{ panel: PanelId; label: string; icon: LucideIcon }> = [
  { panel: 'comments', label: 'Comments', icon: MessageSquare },
  { panel: 'history', label: 'Version history', icon: History },
  { panel: 'ai', label: 'AI facilitator', icon: Sparkles },
];

interface TopBarProps {
  panel: PanelId | null;
  connection: ConnectionState;
  dispatch: Dispatch<BoardUiAction>;
}

export function TopBar({ panel, connection, dispatch }: TopBarProps) {
  const { board, can } = useBoard();
  const readOnlyLabel = can.edit ? null : can.comment ? 'Can comment' : 'View only';

  return (
    <header className={styles.topBar}>
      <div className={`${styles.floating} ${styles.row} ${styles.titleGroup}`}>
        <Logo compact />
        <span className={styles.divider} />
        <h1 className={styles.title} title={board.title}>
          {board.title}
        </h1>
        {readOnlyLabel && <span className="badge">{readOnlyLabel}</span>}
        <ConnectionBadge state={connection} />
      </div>

      <div className={`${styles.floating} ${styles.row}`}>
        <AvatarStack />
        <span className={styles.divider} />
        {PANELS.map(({ panel: id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="icon-btn"
            aria-label={label}
            title={label}
            aria-pressed={panel === id}
            onClick={() => dispatch({ type: 'panelToggled', panel: id })}
          >
            <Icon size={18} />
          </button>
        ))}
        <ExportMenu />
        {/* The board stream (useBoardEvents) carries this user's notifications too. */}
        <NotificationsBell live={false} />
        {can.share && (
          <button type="button" className="btn btn-primary btn-sm" aria-pressed={panel === 'share'} onClick={() => dispatch({ type: 'panelToggled', panel: 'share' })}>
            <Share2 size={15} /> Share
          </button>
        )}
      </div>
    </header>
  );
}
