import type Konva from 'konva';
import { memo } from 'react';
import { Circle, Ellipse, Group, Rect, Text } from 'react-konva';
import type { BoardObject } from '../model/types';
import { useRegisteredNode, type NodeRegistry } from './nodeRegistry';
import { COMMENT_BADGE_NAME, OBJECT_NAME } from './objectNames';
import { FONT_FAMILY, LINE_HEIGHT, PLACEHOLDER_COLOR, TEXT_COLOR, textBoxFor } from './textLayout';
import type { DragHandlers } from './useObjectDrag';

interface ObjectNodeProps {
  object: BoardObject;
  editing: boolean;
  draggable: boolean;
  showText: boolean;
  commentCount: number;
  dragHandlers: DragHandlers;
  registry: NodeRegistry;
}

/**
 * One sticky, shape, text or frame. Memoised: it re-renders only when its own snapshot (or a flag) changes,
 * which is what keeps 2,000 objects smooth.
 */
export const ObjectNode = memo(function ObjectNode({ object, editing, draggable, showText, commentCount, dragHandlers, registry }: ObjectNodeProps) {
  const ref = useRegisteredNode<Konva.Group>(registry, object.id);
  return (
    <Group ref={ref} id={object.id} name={OBJECT_NAME} x={object.x} y={object.y} draggable={draggable} {...dragHandlers}>
      <ObjectBody object={object} />
      {showText && !editing && (object.text || object.type === 'frame') && <ObjectText object={object} />}
      {commentCount > 0 && <CommentBadge x={object.w - 26} count={commentCount} />}
    </Group>
  );
});

function ObjectBody({ object }: { object: BoardObject }) {
  const { w, h, fill, stroke } = object;
  switch (object.type) {
    case 'sticky':
      return <Rect width={w} height={h} fill={fill} stroke={stroke} strokeWidth={1} cornerRadius={4} perfectDrawEnabled={false} />;
    case 'ellipse':
      return (
        <Ellipse x={w / 2} y={h / 2} radiusX={Math.abs(w) / 2} radiusY={Math.abs(h) / 2} fill={fill} stroke={stroke} strokeWidth={2} perfectDrawEnabled={false} />
      );
    case 'frame':
      return <Rect width={w} height={h} fill={fill} stroke={stroke} strokeWidth={1.5} cornerRadius={8} perfectDrawEnabled={false} />;
    case 'text':
      // Transparent by default, but still filled so the whole box can be clicked.
      return <Rect width={w} height={h} fill={fill} perfectDrawEnabled={false} />;
    default:
      return <Rect width={w} height={h} fill={fill} stroke={stroke} strokeWidth={2} cornerRadius={4} perfectDrawEnabled={false} />;
  }
}

/** The object's text; an untitled frame shows a muted "Frame" label. */
function ObjectText({ object }: { object: BoardObject }) {
  const box = textBoxFor(object);
  return (
    <Text
      {...box}
      text={object.text || 'Frame'}
      fontSize={object.fontSize}
      fontFamily={FONT_FAMILY}
      fontStyle={box.bold ? 'bold' : 'normal'}
      fill={object.text ? TEXT_COLOR : PLACEHOLDER_COLOR}
      lineHeight={LINE_HEIGHT}
      wrap="word"
      ellipsis
      listening={false}
      perfectDrawEnabled={false}
    />
  );
}

function CommentBadge({ x, count }: { x: number; count: number }) {
  return (
    <Group name={COMMENT_BADGE_NAME} x={x} y={6}>
      <Circle x={10} y={10} radius={11} fill="#4F46E5" stroke="#FFFFFF" strokeWidth={2} />
      <Text width={20} height={20} y={1} text={count > 9 ? '9+' : String(count)} fontSize={11} fontStyle="bold" fontFamily={FONT_FAMILY} fill="#FFFFFF" align="center" verticalAlign="middle" listening={false} />
    </Group>
  );
}
