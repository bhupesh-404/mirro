import { memo } from 'react';
import { Arrow, Group, Label, Tag, Text } from 'react-konva';
import type { BoardObject } from '../model/types';
import { OBJECT_NAME } from './objectNames';
import { FONT_FAMILY, SELECTION_COLOR, TEXT_COLOR } from './textLayout';
import type { DragHandlers } from './useObjectDrag';

interface ConnectorNodeProps {
  connector: BoardObject;
  /** The drawn segment, already resolved from attached objects. Plain numbers keep the memo effective. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** No end follows an existing object: never attached, or its objects were deleted (see isFreeConnector). */
  free: boolean;
  selected: boolean;
  draggable: boolean;
  showText: boolean;
  dragHandlers: DragHandlers;
}

const LABEL_FONT_SIZE = 14;

/**
 * An arrow. A free connector is drawn relative to its (x, y) so it can be dragged like any object; an attached
 * one is drawn in world coordinates and follows its objects instead.
 */
export const ConnectorNode = memo(function ConnectorNode({ connector, x1, y1, x2, y2, free, selected, draggable, showText, dragHandlers }: ConnectorNodeProps) {
  const originX = free ? connector.x : 0;
  const originY = free ? connector.y : 0;
  const color = selected ? SELECTION_COLOR : connector.stroke;
  const labelWidth = connector.text.length * LABEL_FONT_SIZE * 0.52 + 12;

  return (
    <Group id={connector.id} name={OBJECT_NAME} x={originX} y={originY} draggable={draggable && free} {...dragHandlers}>
      <Arrow
        points={[x1 - originX, y1 - originY, x2 - originX, y2 - originY]}
        stroke={color}
        fill={color}
        strokeWidth={selected ? 3 : 2}
        pointerLength={10}
        pointerWidth={10}
        hitStrokeWidth={16}
        lineCap="round"
        perfectDrawEnabled={false}
      />
      {showText && connector.text && (
        <Label x={(x1 + x2) / 2 - originX - labelWidth / 2} y={(y1 + y2) / 2 - originY - LABEL_FONT_SIZE} listening={false}>
          <Tag fill="#FFFFFF" cornerRadius={4} />
          <Text text={connector.text} fontSize={LABEL_FONT_SIZE} fontFamily={FONT_FAMILY} fill={TEXT_COLOR} padding={6} />
        </Label>
      )}
    </Group>
  );
});
