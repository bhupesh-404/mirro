import { Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import { useBoard } from '../BoardContext';
import { useUndoState } from '../hooks/useUndoState';
import type { BoardActions } from '../useBoardActions';
import { useViewport } from '../viewportStore';
import styles from './Chrome.module.css';

const ZOOM_STEP = 1.2;

/** Bottom-left: undo/redo for this user's own changes, and zoom. */
export function ZoomControls({ actions }: { actions: BoardActions }) {
  const { session, viewport, can } = useBoard();
  const { scale } = useViewport(viewport);
  const { canUndo, canRedo } = useUndoState(session.editor.undoManager);

  return (
    <div className={styles.bottomLeft}>
      {can.edit && (
        <div className={`${styles.floating} ${styles.row}`}>
          <button type="button" className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={actions.undo}>
            <Undo2 size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={actions.redo}>
            <Redo2 size={18} />
          </button>
        </div>
      )}
      <div className={`${styles.floating} ${styles.row}`}>
        <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => actions.zoomBy(1 / ZOOM_STEP)}>
          <Minus size={18} />
        </button>
        <button type="button" className={styles.zoomValue} title="Reset to 100%" onClick={actions.resetZoom}>
          {Math.round(scale * 100)}%
        </button>
        <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => actions.zoomBy(ZOOM_STEP)}>
          <Plus size={18} />
        </button>
        <button type="button" className="icon-btn" aria-label="Fit to content" title="Fit to content (Shift+1)" onClick={actions.fitToContent}>
          <Maximize size={18} />
        </button>
      </div>
    </div>
  );
}
