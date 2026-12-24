import * as Y from "yjs";
import { insertObject, listObjects, objectsMap } from "./board-ops.js";
import { NotFoundError } from "./errors.js";
import type { BoardPersistence } from "./persistence.js";
import { type BoardObject, writeField } from "./schema.js";

/**
 * Version history (contract sections 5.4 and 9). A version is a full snapshot. Restoring never rewinds
 * the update log: the old state is compared with the live document and the difference is written as one
 * ordinary transaction (origin `restore:<userId>`), so it syncs to every browser and can be undone.
 */

export function createVersion(
  persistence: BoardPersistence,
  boardId: string,
  userId: string,
  label: string | null,
): Promise<number> {
  return persistence.writeSnapshot(boardId, { kind: "manual", label, createdBy: userId });
}

/** Saves the current state as a `restore` snapshot (so the restore itself can be rolled back), then restores. */
export async function restoreVersion(
  persistence: BoardPersistence,
  boardId: string,
  doc: Y.Doc,
  versionId: number,
  userId: string,
): Promise<void> {
  const version = await persistence.store.getSnapshot(boardId, versionId);
  if (!version) throw new NotFoundError(`Version ${versionId} not found`);
  const label = version.label ? `Before restoring "${version.label}"` : `Before restoring version ${versionId}`;
  await persistence.writeSnapshot(boardId, { kind: "restore", label, createdBy: userId });
  restoreState(doc, version.data, userId);
}

/** Makes the live `objects` equal to those in `state`, in one transaction. */
export function restoreState(doc: Y.Doc, state: Uint8Array, userId: string): void {
  const oldDoc = new Y.Doc();
  try {
    Y.applyUpdate(oldDoc, state);
    const target = new Map(listObjects(oldDoc).map((object) => [object.id, object]));
    const objects = objectsMap(doc);
    doc.transact(() => {
      for (const id of [...objects.keys()]) {
        if (!target.has(id)) objects.delete(id);
      }
      for (const [id, object] of target) {
        const live = objects.get(id);
        if (live instanceof Y.Map) {
          copyFields(live, object);
        } else {
          insertObject(doc, object);
        }
      }
    }, `restore:${userId}`);
  } finally {
    oldDoc.destroy();
  }
}

/** Only fields that differ are written (writeField skips equal values), so unchanged objects produce no update. */
function copyFields(live: Y.Map<unknown>, object: BoardObject): void {
  for (const key of [...live.keys()]) {
    if (!Object.hasOwn(object, key)) live.delete(key);
  }
  for (const [key, value] of Object.entries(object)) writeField(live, key, value);
}
