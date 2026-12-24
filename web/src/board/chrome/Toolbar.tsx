import { Hand, MousePointer2, type LucideIcon } from 'lucide-react';
import type { Dispatch } from 'react';
import { useBoard } from '../BoardContext';
import type { BoardUiAction, Tool } from '../boardUi';
import { OBJECT_TYPES, SHAPES } from '../shapes';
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
  ...OBJECT_TYPES.map((tool) => ({ tool, ...SHAPES[tool], editOnly: true })),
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
