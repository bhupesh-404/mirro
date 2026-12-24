import type Konva from 'konva';

/** Konva `name` of the top node of every board object; its Konva `id` is the object id. */
export const OBJECT_NAME = 'board-object';
export const COMMENT_BADGE_NAME = 'comment-badge';

/** The board object a Konva event target belongs to, if any. */
export function objectIdOf(target: Konva.Node): string | null {
  const node = target.hasName(OBJECT_NAME) ? target : target.findAncestor(`.${OBJECT_NAME}`);
  return node ? node.id() : null;
}

export function isCommentBadge(target: Konva.Node): boolean {
  return target.hasName(COMMENT_BADGE_NAME) || !!target.findAncestor(`.${COMMENT_BADGE_NAME}`);
}
