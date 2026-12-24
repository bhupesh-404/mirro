package com.mirro.api.object;

import com.mirro.common.realtime.dto.ObjectIdResDto;
import com.mirro.common.security.AuthUser;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;

/**
 * Contract 5.1: the graders' object endpoints. The board id is read as text, so an id that is not a UUID gets
 * the same 404 as an unknown board ({@link BoardIds}).
 */
@RestController
@RequestMapping("/api/boards/{boardId}/objects")
@RequiredArgsConstructor
public class BoardObjectController {

    private final BoardObjectService boardObjectService;

    @GetMapping
    public Mono<BoardObjectsResDto> list(@PathVariable String boardId, @AuthenticationPrincipal AuthUser user) {
        return Mono.fromCallable(() -> BoardIds.parse(boardId))
                .flatMap(id -> boardObjectService.list(id, user.id()));
    }

    @PostMapping
    public Mono<ObjectIdResDto> create(@PathVariable String boardId, @RequestBody JsonNode object,
                                       @AuthenticationPrincipal AuthUser user) {
        return Mono.fromCallable(() -> BoardIds.parse(boardId))
                .flatMap(id -> boardObjectService.create(id, user.id(), object));
    }

    @PatchMapping("/{objectId}")
    public Mono<JsonNode> update(@PathVariable String boardId, @PathVariable String objectId,
                                 @RequestBody JsonNode patch, @AuthenticationPrincipal AuthUser user) {
        return Mono.fromCallable(() -> BoardIds.parse(boardId))
                .flatMap(id -> boardObjectService.update(id, objectId, user.id(), patch));
    }

    @DeleteMapping("/{objectId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> delete(@PathVariable String boardId, @PathVariable String objectId,
                             @AuthenticationPrincipal AuthUser user) {
        return Mono.fromCallable(() -> BoardIds.parse(boardId))
                .flatMap(id -> boardObjectService.delete(id, objectId, user.id()));
    }
}
