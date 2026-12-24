package com.mirro.worker.job;

import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.common.realtime.dto.BoardObjectDraft;
import com.mirro.common.realtime.dto.ObjectPatch;
import com.mirro.worker.layout.Box;

/** Builds the engine's AI operations (contract section 7). */
final class Operations {

    private Operations() {
    }

    static AiOperation create(BoardObjectDraft object) {
        return new AiOperation(AiOperation.CREATE, null, object, null);
    }

    /** Moves an existing object and puts it in a frame. */
    static AiOperation move(String id, double x, double y, String frameId) {
        return new AiOperation(AiOperation.UPDATE, id, null, new ObjectPatch(x, y, frameId));
    }

    /** A draft of the given type covering {@code box}; callers add type-specific fields. */
    static BoardObjectDraft.BoardObjectDraftBuilder shape(String id, ObjectType type, Box box, String text) {
        return BoardObjectDraft.builder().id(id).type(type).x(box.x()).y(box.y()).w(box.w()).h(box.h()).text(text);
    }
}
