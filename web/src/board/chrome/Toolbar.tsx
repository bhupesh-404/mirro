import { Circle, Frame, Hand, MousePointer2, Spline, Square, StickyNote, Type, type LucideIcon } from 'lucide-react';
import type { Dispatch } from 'react';
import { useBoard } from '../BoardContext';
import type { BoardUiAction, Tool } from '../boardUi';
import type { BoardActions } from '../useBoardActions';
import styles from './Chrome.module.css';
import { TemplateMenu } from './TemplateMenu';
import { VoiceButton } from './VoiceButton';

interface ToolButton {
  tool: Tool;
  label: string;
  shortcut: string;
  icon: LucideIcon;
  editOnly: boolean;
}

const TOOLS: ToolButton[] = [
  { tool: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2, editOnly: false },
  { tool: 'hand', label: 'Hand (pan)', shortcut: 'H', icon: Hand, editOnly: false },
  { tool: 'sticky', label: 'Sticky note', shortcut: 'N', icon: StickyNote, editOnly: true },
  { tool: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square, editOnly: true },
  { tool: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: Circle, editOnly: true },
  { tool: 'text', label: 'Text', shortcut: 'T', icon: Type, editOnly: true },
  { tool: 'connector', label: 'Connector', shortcut: 'L', icon: Spline, editOnly: true },
  { tool: 'frame', label: 'Frame', shortcut: 'F', icon: Frame, editOnly: true },
];

/** Vertical tool palette on the left. Viewers and commenters only get Select and Hand. */
export function Toolbar({ tool, dispatch, actions }: { tool: Tool; dispatch: Dispatch<BoardUiAction>; actions: BoardActions }) {
  const { can } = useBoard();
  return (
    <nav className={`${styles.floating} ${styles.toolbar}`} aria-label="Tools">
      {TOOLS.filter((t) => can.edit || !t.editOnly).map(({ tool: value, label, shortcut, icon: Icon }) => (
        <button
          key={value}
          type="button"
          className="icon-btn"
          aria-label={label}
          title={`${label} (${shortcut})`}
          aria-pressed={tool === value}
          onClick={() => dispatch({ type: 'toolChosen', tool: value })}
        >
          <Icon size={18} />
        </button>
      ))}
      {can.edit && (
        <>
          <span className={styles.divider} />
          <TemplateMenu actions={actions} />
          <VoiceButton actions={actions} />
        </>
      )}
    </nav>
  );
}
