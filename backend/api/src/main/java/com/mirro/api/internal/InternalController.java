package com.mirro.api.internal;

import com.mirro.api.board.BoardAccessService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * Contract section 8: the realtime engine asks for a user's role when a WebSocket connects.
 * {@code InternalSecretFilter} has already checked {@code X-Internal-Secret}; Caddy never routes /internal/*.
 */
@RestController
@RequiredArgsConstructor
public class InternalController {

    private final BoardAccessService boardAccessService;

    @GetMapping("/internal/boards/{boardId}/members/{userId}/role")
    public Mono<RoleResDto> role(@PathVariable UUID boardId, @PathVariable UUID userId) {
        return boardAccessService.requireAnyRole(boardId, userId).map(RoleResDto::new);
    }
}
