package com.mirro.api.event;

import com.mirro.common.security.AuthUser;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import tools.jackson.databind.JsonNode;

/** Both streams also accept {@code ?access_token=}, because {@code EventSource} cannot send headers. */
@RestController
@RequiredArgsConstructor
public class LiveEventController {

    private final LiveEventService liveEventService;

    @GetMapping(value = "/api/boards/{boardId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<JsonNode>> boardEvents(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return liveEventService.boardEvents(boardId, user.id());
    }

    @GetMapping(value = "/api/notifications/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<JsonNode>> notificationEvents(@AuthenticationPrincipal AuthUser user) {
        return liveEventService.notificationEvents(user.id());
    }
}
