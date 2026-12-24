import { memo } from 'react';
import { Layer } from 'react-konva';
import { connectorSegment, isFreeConnector } from '../model/connectors';
import type { BoardObject, ObjectLookup } from '../model/types';
import { ConnectorNode } from './ConnectorNode';
import type { NodeRegistry } from './nodeRegistry';
import { ObjectNode } from './ObjectNode';
import type { DragHandlers } from './useObjectDrag';

interface ObjectLayerProps {
  /** Culled objects in paint order. */
  objects: readonly BoardObject[];
  lookup: ObjectLookup;
  selected: ReadonlySet<string>;
  editingId: string | null;
  draggable: boolean;
  showText: boolean;
  commentCounts: ReadonlyMap<string, number>;
  dragHandlers: DragHandlers;
  registry: NodeRegistry;
  /**
   * False while the view pans or zooms: Konva then skips redrawing the layer's hit canvas on every frame
   * (nothing can be clicked mid-pan anyway), which halves the drawing work with many objects on screen.
   */
  listening: boolean;
}

/**
 * The board objects. Memoised as a whole: panning changes only the Stage transform, so this layer re-renders
 * just when the culled list, the selection or an object changes.
 */
export const ObjectLayer = memo(function ObjectLayer({
  objects,
  lookup,
  selected,
  editingId,
  draggable,
  showText,
  commentCounts,
  dragHandlers,
  registry,
  listening,
}: ObjectLayerProps) {
  return (
    <Layer listening={listening}>
      {objects.map((object) => {
        if (object.type !== 'connector') {
          return (
            <ObjectNode
              key={object.id}
              object={object}
              editing={object.id === editingId}
              draggable={draggable}
              showText={showText}
              commentCount={commentCounts.get(object.id) ?? 0}
              dragHandlers={dragHandlers}
              registry={registry}
            />
          );
        }
        const { start, end } = connectorSegment(object, lookup);
        return (
          <ConnectorNode
            key={object.id}
            connector={object}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            free={isFreeConnector(object, lookup)}
            selected={selected.has(object.id)}
            draggable={draggable}
            showText={showText}
            dragHandlers={dragHandlers}
          />
        );
      })}
    </Layer>
  );
});
