import { CheckCircle2, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Member } from '../../../api/boards';
import type { Comment } from '../../../api/comments';
import { errorMessage } from '../../../api/http';
import { Avatar } from '../../../ui/Avatar';
import { timeAgo } from '../../../ui/format';
import { useBoard } from '../../BoardContext';
import styles from './Comments.module.css';
import { CommentComposer } from './CommentComposer';
import { splitMentions } from './mentions';
import type { Thread } from './threads';
import { useCommentMutations } from './useComments';

interface CommentThreadProps {
  thread: Thread;
  members: readonly Member[];
  focusedCommentId: string | null;
}

export function CommentThread({ thread, members, focusedCommentId }: CommentThreadProps) {
  const { board, can } = useBoard();
  const { create, setResolved } = useCommentMutations(board.id);
  const [replying, setReplying] = useState(false);
  const { root, replies } = thread;

  const reply = (body: string, mentions: string[]) =>
    create.mutateAsync({ parentId: root.id, objectId: root.objectId, body, mentions }).then(() => setReplying(false));

  return (
    <article className={styles.thread} data-resolved={root.resolved}>
      {[root, ...replies].map((comment) => (
        <CommentItem key={comment.id} comment={comment} members={members} focused={comment.id === focusedCommentId} />
      ))}
      {can.comment && !replying && (
        <div className={styles.threadActions}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReplying(true)}>
            Reply
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={setResolved.isPending}
            onClick={() => setResolved.mutate({ id: root.id, resolved: !root.resolved })}
          >
            {root.resolved ? <RotateCcw size={14} /> : <CheckCircle2 size={14} />}
            {root.resolved ? 'Reopen' : 'Resolve'}
          </button>
        </div>
      )}
      {setResolved.isError && (
        <p className="alert" role="alert">
          Could not {root.resolved ? 'reopen' : 'resolve'} this thread: {errorMessage(setResolved.error)}
        </p>
      )}
      {replying && (
        <CommentComposer
          members={members}
          placeholder="Reply…"
          submitLabel="Reply"
          pending={create.isPending}
          autoFocus
          onSubmit={reply}
          onCancel={() => setReplying(false)}
        />
      )}
    </article>
  );
}

function CommentItem({ comment, members, focused }: { comment: Comment; members: readonly Member[]; focused: boolean }) {
  const { board, user } = useBoard();
  const { remove } = useCommentMutations(board.id);
  const ref = useRef<HTMLDivElement>(null);
  const canDelete = comment.authorId === user.id || board.role === 'owner';

  // Bring a comment opened from a notification into view.
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focused]);

  return (
    <div ref={ref} className={styles.comment} data-focused={focused}>
      <Avatar userId={comment.authorId} name={comment.authorName} size={26} />
      <div className={styles.commentBody}>
        <div className={styles.commentMeta}>
          <strong>{comment.authorName}</strong>
          <span className="muted">{timeAgo(comment.createdAt)}</span>
          {canDelete && (
            <button
              type="button"
              className={styles.deleteComment}
              aria-label="Delete comment"
              title="Delete"
              disabled={remove.isPending}
              onClick={() => remove.mutate(comment.id)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
        {remove.isError && (
          <p className="alert" role="alert">
            Could not delete this comment: {errorMessage(remove.error)}
          </p>
        )}
        <p className={styles.commentText}>
          {splitMentions(comment.body, members.map((m) => m.name)).map((part, i) =>
            part.mention ? (
              <span key={i} className={styles.mention}>
                {part.text}
              </span>
            ) : (
              part.text
            ),
          )}
        </p>
      </div>
    </div>
  );
}
