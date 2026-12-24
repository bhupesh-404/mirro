package com.mirro.api.object;

import com.mirro.api.board.BoardAccessService;
import com.mirro.common.error.MirroException;
import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.RealtimeClient;
import com.mirro.common.realtime.dto.ObjectIdResDto;
import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;

/**
 * Board objects live only in the realtime engine. This service checks the caller's role and forwards the
 * call; the engine validates fields and applies the change in one transaction, so open browsers see it live.
 */
@Service
@RequiredArgsConstructor
public class BoardObjectService {

    private final BoardAccessService boardAccessService;
    private final RealtimeClient realtimeClient;

    public Mono<BoardObjectsResDto> list(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(realtimeClient.listObjects(boardId))
                .collectList()
                .map(BoardObjectsResDto::new);
    }

    public Mono<ObjectIdResDto> create(UUID boardId, UUID userId, JsonNode object) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .thenReturn(object)
                .filter(BoardObjectService::hasKnownType)
                .switchIfEmpty(Mono.error(MirroException.badRequest(
                        "type must be one of sticky, rect, ellipse, text, connector, frame")))
                .flatMap(valid -> realtimeClient.createObject(boardId, userId, valid))
                .map(ObjectIdResDto::new);
    }

    public Mono<JsonNode> update(UUID boardId, String objectId, UUID userId, JsonNode patch) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .thenReturn(patch)
                .filter(JsonNode::isObject)
                .switchIfEmpty(Mono.error(MirroException.badRequest("Body must be a JSON object")))
                .flatMap(valid -> realtimeClient.updateObject(boardId, objectId, userId, valid));
    }

    public Mono<Void> delete(UUID boardId, String objectId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .then(realtimeClient.deleteObject(boardId, objectId, userId));
    }

    /** Checked here so a bad type fails fast; all other field checks belong to the engine. */
    static boolean hasKnownType(JsonNode object) {
        JsonNode type = object.get("type");
        return object.isObject() && type != null && type.isString() && ObjectType.isKnown(type.asString());
    }
}
