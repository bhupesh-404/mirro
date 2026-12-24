import { useState } from 'react';
import { errorMessage } from '../../../api/http';
import { InlineLoader } from '../../../ui/PageStatus';
import { useBoard } from '../../BoardContext';
import { useBoardObjects } from '../../hooks/useBoardObjects';
import type { BoardObject } from '../../model/types';
import shared from '../Panels.module.css';
import styles from './Comments.module.css';
import { SidePanel } from '../SidePanel';
import { CommentComposer } from './CommentComposer';
import { CommentThread } from './CommentThread';
import { threadsFor } from './threads';
import { useCommentMutations, useCommentsQuery, useMembersQuery } from './useComments';

interface CommentsPanelProps {
  selection: readonly string[];
  focusedCommentId: string | null;
  onClose: () => void;
}

const TYPE_NAMES: Record<BoardObject['type'], string> = {
  sticky: 'sticky note',
  rect: 'rectangle',
  ellipse: 'ellipse',
  text: 'text',
  connector: 'connector',
  frame: 'frame',
};

/** Threads on the selected object, or on the board when nothing (or several things) is selected. */
export function CommentsPanel({ selection, focusedCommentId, onClose }: CommentsPanelProps) {
  const { board, can, session } = useBoard();
  const objects = useBoardObjects(session.store);
  const comments = useCommentsQuery(board.id);
  const members = useMembersQuery(board.id).data ?? [];
  const { create } = useCommentMutations(board.id);
  const [showResolved, setShowResolved] = useState(false);

  const target = selection.length === 1 ? objects.get(selection[0]) : undefined;
  const threads = threadsFor(comments.data ?? [], target?.id ?? null);
  const visible = threads.filter((t) => showResolved || !t.root.resolved || t.root.id === focusedCommentId);
  const resolvedCount = threads.length - threads.filter((t) => !t.root.resolved).length;

  const startThread = (body: string, mentions: string[]) => create.mutateAsync({ objectId: target?.id ?? null, body, mentions });

  return (
    <SidePanel title="Comments" onClose={onClose}>
      <div className={shared.context}>
        {target ? (
          <>
            On {TYPE_NAMES[target.type]} <strong>{describe(target)}</strong>
          </>
        ) : (
          'Board comments. Select an object to comment on it.'
        )}
      </div>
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
        <CommentThread key={thread.root.id} thread={thread} members={members} focusedCommentId={focusedCommentId} />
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

function describe(object: BoardObject): string {
  const text = object.text.trim();
  return text ? `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”` : '';
}
