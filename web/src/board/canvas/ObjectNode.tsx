import type Konva from 'konva';
import { memo } from 'react';
import { Circle, Group, Text } from 'react-konva';
import type { BoardObject } from '../model';
import { LINE_HEIGHT, SHAPES, type BoxType } from '../shapes';
import { useRegisteredNode, type NodeRegistry } from './nodeRegistry';
import { COMMENT_BADGE_NAME, OBJECT_NAME } from './objectNames';
import { OutlineNode } from './OutlineNode';
import { FONT_FAMILY, PLACEHOLDER_COLOR, TEXT_COLOR } from './textStyle';
import type { DragHandlers } from './useObjectDrag';

type BoxObject = BoardObject & { type: BoxType };

interface ObjectNodeProps {
  object: BoxObject;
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
      {showText && !editing && (object.text || SHAPES[object.type].placeholder) && <ObjectText object={object} />}
      {commentCount > 0 && <CommentBadge x={object.w - 26} count={commentCount} />}
    </Group>
  );
});

function ObjectBody({ object }: { object: BoxObject }) {
  const { w, h, fill, stroke } = object;
  const { outline } = SHAPES[object.type];
  const border = outline.strokeWidth > 0 ? { stroke, strokeWidth: outline.strokeWidth } : undefined;
  return <OutlineNode outline={outline} w={w} h={h} fill={fill} {...border} />;
}

/** The object's text, or its shape's muted placeholder (an untitled frame says "Frame"). */
function ObjectText({ object }: { object: BoxObject }) {
  const { textBox, placeholder } = SHAPES[object.type];
  const box = textBox(object);
  return (
    <Text
      {...box}
      text={object.text || placeholder}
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
