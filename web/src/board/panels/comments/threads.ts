import type { Comment } from '../../../api';

export interface Thread {
  root: Comment;
  replies: Comment[];
}

/** The top-level comment a comment belongs to (itself for a top-level comment). */
export function threadRootOf(comments: readonly Comment[], commentId: string): Comment | undefined {
  const comment = comments.find((c) => c.id === commentId);
  return comment?.parentId ? comments.find((c) => c.id === comment.parentId) : comment;
}

/** Every thread on the board. Comments arrive oldest first, so order is kept. */
export function allThreads(comments: readonly Comment[]): Thread[] {
  const threads = new Map<string, Thread>();
  for (const comment of comments) {
    if (!comment.parentId) threads.set(comment.id, { root: comment, replies: [] });
  }
  for (const comment of comments) {
    if (comment.parentId) threads.get(comment.parentId)?.replies.push(comment);
  }
  return [...threads.values()];
}

/** Threads on one object. */
export function threadsFor(comments: readonly Comment[], objectId: string): Thread[] {
  return allThreads(comments).filter((thread) => thread.root.objectId === objectId);
}

/** Number of comments in open (unresolved) threads, per object: the badge drawn on the canvas. */
export function commentCountsByObject(comments: readonly Comment[]): Map<string, number> {
  const roots = new Map(comments.filter((c) => !c.parentId).map((c) => [c.id, c]));
  const counts = new Map<string, number>();
  for (const comment of comments) {
    const root = comment.parentId ? roots.get(comment.parentId) : comment;
    if (root?.objectId && !root.resolved) counts.set(root.objectId, (counts.get(root.objectId) ?? 0) + 1);
  }
  return counts;
}
