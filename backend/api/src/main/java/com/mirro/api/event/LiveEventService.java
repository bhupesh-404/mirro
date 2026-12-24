package com.mirro.api.event;

import com.mirro.api.board.BoardAccessService;
import com.mirro.common.events.EventType;
import com.mirro.common.events.MirroEvent;
import com.mirro.common.security.Role;
import java.time.Duration;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * Contract 5.7: per-board and per-user SSE streams cut from the shared {@code mirro_events} feed. Both streams
 * also carry a {@code resync} event when the API's LISTEN connection comes back after an outage: events sent
 * meanwhile were lost, so the client should refetch what it shows (jobs, comments, versions, notifications).
 */
@Service
@RequiredArgsConstructor
public class LiveEventService {

    static final Duration PING_INTERVAL = Duration.ofSeconds(20);
    static final String RESYNC_EVENT = "resync";
    /** SSE clients ignore an event without data, so {@code resync} carries a small JSON body. */
    private static final JsonNode RESYNC_DATA = JsonNodeFactory.instance.objectNode().put("reason", "events_missed");
    private static final Set<EventType> BOARD_EVENTS = EnumSet.of(EventType.AI_JOB, EventType.COMMENT, EventType.VERSION);

    private final MirroEventStream eventStream;
    private final BoardAccessService boardAccessService;

    /**
     * The board's events plus the caller's own notifications, so an open board needs one stream, not two:
     * browsers allow only 6 HTTP/1.1 connections per site, and long-lived streams count against that limit.
     * The role is checked once, before the stream opens; an error here is still a normal JSON 403/404.
     */
    public Flux<ServerSentEvent<JsonNode>> boardEvents(UUID boardId, UUID userId) {
        Flux<ServerSentEvent<JsonNode>> events = eventStream.events()
                .filter(event -> isBoardEvent(event, boardId) || isNotificationFor(event, userId))
                .map(LiveEventService::toServerSentEvent);
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(Flux.merge(pings(), events, resyncs()));
    }

    public Flux<ServerSentEvent<JsonNode>> notificationEvents(UUID userId) {
        Flux<ServerSentEvent<JsonNode>> events = eventStream.events()
                .filter(event -> isNotificationFor(event, userId))
                .map(LiveEventService::toServerSentEvent);
        return Flux.merge(pings(), events, resyncs());
    }

    private static boolean isBoardEvent(MirroEvent event, UUID boardId) {
        return BOARD_EVENTS.contains(event.getType()) && boardId.equals(event.getBoardId());
    }

    private static boolean isNotificationFor(MirroEvent event, UUID userId) {
        return EventType.NOTIFICATION.equals(event.getType()) && userId.equals(event.getUserId());
    }

    /**
     * {@code : ping} comment lines keep proxies from closing an idle stream. The first one goes out at once,
     * which also tells the client the stream is live.
     */
    private static Flux<ServerSentEvent<JsonNode>> pings() {
        // Spring writes ":" + comment, so the leading space produces the contract's ": ping".
        return Flux.interval(Duration.ZERO, PING_INTERVAL)
                .map(tick -> ServerSentEvent.<JsonNode>builder().comment(" ping").build());
    }

    private Flux<ServerSentEvent<JsonNode>> resyncs() {
        return eventStream.reconnects()
                .map(reconnect -> ServerSentEvent.builder(RESYNC_DATA).event(RESYNC_EVENT).build());
    }

    private static ServerSentEvent<JsonNode> toServerSentEvent(MirroEvent event) {
        return ServerSentEvent.builder(event.getData()).event(event.getType().value()).build();
    }
}
