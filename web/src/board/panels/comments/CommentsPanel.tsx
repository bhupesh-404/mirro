import { useState } from 'react';
import { errorMessage } from '../../../api';
import { InlineLoader } from '../../../ui';
import { useBoard } from '../../BoardContext';
import { useBoardObjects } from '../../hooks/useBoardObjects';
import type { BoardObject } from '../../model';
import { shapeName } from '../../shapes';
import shared from '../Panels.module.css';
import styles from './Comments.module.css';
import { SidePanel } from '../SidePanel';
import { CommentComposer } from './CommentComposer';
import { CommentThread } from './CommentThread';
import { allThreads, threadsFor } from './threads';
import { useCommentMutations, useCommentsQuery, useMembersQuery } from './useComments';

interface CommentsPanelProps {
  selection: readonly string[];
  focusedCommentId: string | null;
  /** Selects an object and brings it into view; the panel then shows only its threads. */
  onShowObject: (id: string) => void;
  /** Clears the selection, which brings back the threads of the whole board. */
  onShowAll: () => void;
  onClose: () => void;
}

/** Threads on the selected object, or every thread on the board when nothing (or several things) is selected. */
export function CommentsPanel({ selection, focusedCommentId, onShowObject, onShowAll, onClose }: CommentsPanelProps) {
  const { board, can, session } = useBoard();
  const objects = useBoardObjects(session.store);
  const comments = useCommentsQuery(board.id);
  const members = useMembersQuery(board.id).data ?? [];
  const { create } = useCommentMutations(board.id);
  const [showResolved, setShowResolved] = useState(false);

  const target = selection.length === 1 ? objects.get(selection[0]) : undefined;
  const threads = target ? threadsFor(comments.data ?? [], target.id) : allThreads(comments.data ?? []);
  const visible = threads.filter((t) => showResolved || !t.root.resolved || t.root.id === focusedCommentId);
  const resolvedCount = threads.length - threads.filter((t) => !t.root.resolved).length;

  const startThread = (body: string, mentions: string[]) => create.mutateAsync({ objectId: target?.id ?? null, body, mentions });

  return (
    <SidePanel title="Comments" onClose={onClose}>
      {target ? (
        <div className={`${shared.context} ${styles.target}`}>
          <span>
            On {shapeName(target.type)} <strong>{describe(target)}</strong>
          </span>
          <button type="button" className="btn btn-sm" onClick={onShowAll}>
            All comments
          </button>
        </div>
      ) : (
        <div className={shared.context}>All comments on this board. Select an object to comment on it.</div>
      )}
      {resolvedCount > 0 && (
        <label className={styles.checkbox}>
          <input type="checkbox" checked={showResolved} onChange={(event) => setShowResolved(event.target.checked)} />
          Show {resolvedCount} resolved
        </label>
      )}

      {comments.isPending && <InlineLoader label="Loading comments…" />}
      {comments.isError && <p className="alert">{errorMessage(comments.error)}</p>}
      {comments.isSuccess && visible.length === 0 && <p className={shared.empty}>No comments yet.{can.comment && ' Start the conversation below.'}</p>}
      {visible.map((thread) => (
        <CommentThread key={thread.root.id} thread={thread} members={members} focusedCommentId={focusedCommentId}>
          {!target && thread.root.objectId && (
            <ThreadPlace object={objects.get(thread.root.objectId)} onShow={onShowObject} />
          )}
        </CommentThread>
      ))}

      {can.comment ? (
        <div className={styles.stickyFooter}>
          {create.isError && <p className="alert">{errorMessage(create.error)}</p>}
          <CommentComposer
            members={members}
            placeholder={target ? 'Comment on this object…' : 'Comment on the board…'}
            submitLabel="Comment"
            pending={create.isPending}
            onSubmit={startThread}
          />
        </div>
      ) : (
        <p className={shared.empty}>Viewers can read comments but not write them.</p>
      )}
    </SidePanel>
  );
}

/** Says which object a thread is on, in the list of the whole board. */
function ThreadPlace({ object, onShow }: { object: BoardObject | undefined; onShow: (id: string) => void }) {
  if (!object) return <span className={styles.place}>On an object that was deleted</span>;
  return (
    <button type="button" className={styles.place} title="Show on the board" onClick={() => onShow(object.id)}>
      On {shapeName(object.type)} <strong>{describe(object)}</strong>
    </button>
  );
}

function describe(object: BoardObject): string {
  const text = object.text.trim();
  return text ? `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”` : '';
}
