import type Konva from 'konva';
import { useEffect, useRef } from 'react';
import { Transformer } from 'react-konva';
import type { ObjectMap } from '../model/scene';
import type { BoardObject, ObjectPatch } from '../model/types';
import type { NodeRegistry } from './nodeRegistry';
import { SELECTION_COLOR } from './textLayout';

const MIN_SIZE = 16;

interface SelectionTransformerProps {
  selection: readonly string[];
  objects: ObjectMap;
  registry: NodeRegistry;
  editable: boolean;
  onResizeStart: () => void;
  onResize: (patches: Array<[string, ObjectPatch]>) => void;
}

/** Selection box with resize handles (Konva Transformer). Connectors are shown as selected by their colour instead. */
export function SelectionTransformer({ selection, objects, registry, editable, onResizeStart, onResize }: SelectionTransformerProps) {
  const ref = useRef<Konva.Transformer>(null);
  const shown = useRef<ReadonlyArray<BoardObject | undefined>>([]);

  // Attach the transformer to the selected Konva nodes after React has drawn them. Nodes come from the registry
  // (no walk over the whole stage), and are re-attached only when they change, so a drag or resize in progress
  // is not disturbed by other people's edits.
  useEffect(() => {
    const transformer = ref.current;
    if (!transformer) return;
    const ids = selection.filter((id) => {
      const type = objects.get(id)?.type;
      return type !== undefined && type !== 'connector';
    });
    const wanted = ids.flatMap((id) => registry.get(id) ?? []);
    const current = transformer.nodes();
    const sameNodes = current.length === wanted.length && current.every((node, i) => node === wanted[i]);
    if (!sameNodes) {
      transformer.nodes(wanted);
    } else if (!transformer.isTransforming()) {
      // A selected object changed size (here or remotely): its Group transform did not change, so tell Konva.
      const objectsNow = ids.map((id) => objects.get(id));
      const changed = objectsNow.length !== shown.current.length || objectsNow.some((o, i) => o !== shown.current[i]);
      if (changed) transformer.forceUpdate();
    }
    shown.current = ids.map((id) => objects.get(id));
  }, [selection, objects, registry]);

  // Konva resizes by scaling the node; turn that scale back into w/h so text and strokes stay crisp.
  const handleTransformEnd = () => {
    const patches = ref.current!.nodes().flatMap((node): Array<[string, ObjectPatch]> => {
      const object = objects.get(node.id());
      if (!object) return [];
      const patch = {
        x: node.x(),
        y: node.y(),
        w: Math.max(MIN_SIZE, object.w * node.scaleX()),
        h: Math.max(MIN_SIZE, object.h * node.scaleY()),
      };
      node.scale({ x: 1, y: 1 });
      return [[object.id, patch]];
    });
    onResize(patches);
  };

  return (
    <Transformer
      ref={ref}
      rotateEnabled={false}
      flipEnabled={false}
      resizeEnabled={editable}
      ignoreStroke
      borderStroke={SELECTION_COLOR}
      borderStrokeWidth={1.5}
      anchorStroke={SELECTION_COLOR}
      anchorSize={9}
      anchorCornerRadius={2}
      boundBoxFunc={(previous, next) => (Math.abs(next.width) < MIN_SIZE || Math.abs(next.height) < MIN_SIZE ? previous : next)}
      onTransformStart={onResizeStart}
      onTransformEnd={handleTransformEnd}
    />
  );
}
