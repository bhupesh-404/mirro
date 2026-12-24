import { Fragment, memo } from 'react';
import { Group, Label, Layer, Path, Rect, Tag, Text } from 'react-konva';
import type { Awareness } from 'y-protocols/awareness';
import { lookupIn, objectBounds, type ObjectMap } from '../model/scene';
import type { Point } from '../model/types';
import { usePeers } from '../sync/usePeers';
import { FONT_FAMILY } from './textLayout';

interface PresenceLayerProps {
  awareness: Awareness;
  objects: ObjectMap;
  scale: number;
}

const CURSOR_PATH = 'M0 0 L0 17 L4.5 12.5 L7.5 19.5 L10.5 18.2 L7.5 11.4 L13.5 11.4 Z';
const OUTLINE_GAP = 4;

/**
 * Other people's cursors (with names) and selections, on their own non-listening layer: cursor updates redraw
 * only this layer, never the objects. Memoised so panning does not re-render it.
 */
export const PresenceLayer = memo(function PresenceLayer({ awareness, objects, scale }: PresenceLayerProps) {
  const peers = usePeers(awareness);
  const lookup = lookupIn(objects);
  const gap = OUTLINE_GAP / scale;

  return (
    <Layer listening={false}>
      {peers.map((peer) => (
        <Fragment key={peer.clientId}>
          {peer.selection.map((id) => {
            const object = objects.get(id);
            if (!object) return null;
            const bounds = objectBounds(object, lookup);
            return (
              <Rect
                key={id}
                x={bounds.x - gap}
                y={bounds.y - gap}
                width={bounds.w + gap * 2}
                height={bounds.h + gap * 2}
                stroke={peer.user.color}
                strokeWidth={2 / scale}
                cornerRadius={4 / scale}
              />
            );
          })}
          {peer.cursor && <RemoteCursor position={peer.cursor} name={peer.user.name} color={peer.user.color} scale={scale} />}
        </Fragment>
      ))}
    </Layer>
  );
});

/** Drawn at constant screen size whatever the zoom. */
function RemoteCursor({ position, name, color, scale }: { position: Point; name: string; color: string; scale: number }) {
  return (
    <Group x={position.x} y={position.y} scaleX={1 / scale} scaleY={1 / scale}>
      <Path data={CURSOR_PATH} fill={color} stroke="#FFFFFF" strokeWidth={1.2} />
      <Label x={12} y={20}>
        <Tag fill={color} cornerRadius={4} />
        <Text text={name} fontSize={12} fontFamily={FONT_FAMILY} fontStyle="600" fill="#FFFFFF" padding={4} />
      </Label>
    </Group>
  );
}
