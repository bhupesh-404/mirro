package com.mirro.api.object;

import com.mirro.common.error.MirroException;
import java.util.UUID;

/**
 * Board ids on the graders' object routes. An id that is not a UUID names no board, so it is a 404 like any
 * unknown board, not a 400 about the id's format.
 */
final class BoardIds {

    private BoardIds() {
    }

    static UUID parse(String boardId) {
        try {
            return UUID.fromString(boardId);
        } catch (IllegalArgumentException notAUuid) {
            throw MirroException.notFound("Board not found");
        }
    }
}
