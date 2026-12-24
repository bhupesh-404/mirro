import { Copy, MessageSquarePlus, Trash2 } from 'lucide-react';
import type { Dispatch } from 'react';
import { useBoard } from '../BoardContext';
import type { BoardUiAction } from '../boardUi';
import type { BoardActions } from '../useBoardActions';
import styles from './Chrome.module.css';

const SWATCHES = ['#FFE58F', '#B7EB8F', '#91D5FF', '#FFADD2', '#D3ADF7', '#FFD8BF', '#FFFFFF', '#E5E7EB'];

interface SelectionBarProps {
  selection: readonly string[];
  dispatch: Dispatch<BoardUiAction>;
  actions: BoardActions;
}

/** Floating bar for the current selection: colour, duplicate, delete, and comments. */
export function SelectionBar({ selection, dispatch, actions }: SelectionBarProps) {
  const { can } = useBoard();
  const single = selection.length === 1 ? selection[0] : null;

  return (
    <div className={`${styles.floating} ${styles.row} ${styles.selectionBar}`} role="toolbar" aria-label="Selection">
      <span className={styles.selectionCount}>{selection.length} selected</span>
      {can.edit && (
        <>
          <span className={styles.divider} />
          {SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              className={styles.swatch}
              style={{ background: color }}
              aria-label={`Colour ${color}`}
              title={color}
              onClick={() => actions.colorSelection(color)}
            />
          ))}
          <span className={styles.divider} />
          <button type="button" className="icon-btn" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={actions.duplicateSelection}>
            <Copy size={17} />
          </button>
          <button type="button" className="icon-btn" aria-label="Delete" title="Delete (Del)" onClick={actions.deleteSelection}>
            <Trash2 size={17} />
          </button>
        </>
      )}
      {single && (
        <button type="button" className="icon-btn" aria-label="Comments on this object" title="Comments" onClick={() => dispatch({ type: 'commentsOpened', objectId: single })}>
          <MessageSquarePlus size={17} />
        </button>
      )}
    </div>
  );
}
