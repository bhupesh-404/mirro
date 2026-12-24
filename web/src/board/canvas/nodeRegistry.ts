import type Konva from 'konva';
import { useCallback } from 'react';

/**
 * The Konva node of each drawn board object, by object id. Lets the selection transformer find selected nodes
 * directly instead of walking every node on the stage after each change.
 */
export class NodeRegistry {
  private readonly nodes = new Map<string, Konva.Node>();

  set(id: string, node: Konva.Node): void {
    this.nodes.set(id, node);
  }

  /** Removes the entry only if it still points at `node` (a remount may have replaced it already). */
  delete(id: string, node: Konva.Node): void {
    if (this.nodes.get(id) === node) this.nodes.delete(id);
  }

  get(id: string): Konva.Node | undefined {
    return this.nodes.get(id);
  }
}

/** A stable callback ref that keeps `registry` up to date for one object's top node. */
export function useRegisteredNode<T extends Konva.Node>(registry: NodeRegistry, id: string) {
  return useCallback(
    (node: T | null) => {
      if (!node) return;
      registry.set(id, node);
      return () => registry.delete(id, node);
    },
    [registry, id],
  );
}
