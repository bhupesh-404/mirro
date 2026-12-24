package com.mirro.api.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.mirro.api.board.BoardAccessService;
import com.mirro.common.events.PgEventListener;
import com.mirro.common.security.Role;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.reactivestreams.Subscription;
import org.springframework.http.codec.ServerSentEvent;
import reactor.core.publisher.BaseSubscriber;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import reactor.test.StepVerifier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The fan-out from the one LISTEN connection to many SSE clients, without HTTP or a database. */
@ExtendWith(MockitoExtension.class)
class LiveEventServiceTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private final Sinks.Many<String> payloads = Sinks.many().multicast().directBestEffort();
    private final Sinks.Many<Long> reconnects = Sinks.many().multicast().directBestEffort();
    private final UUID boardId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();

    @Mock
    private PgEventListener listener;
    @Mock
    private BoardAccessService boardAccessService;

    private LiveEventService service;

    @BeforeEach
    void wire() {
        when(listener.payloads()).thenReturn(payloads.asFlux());
        when(listener.reconnects()).thenReturn(reconnects.asFlux());
        when(boardAccessService.requireRole(boardId, userId, Role.VIEWER)).thenReturn(Mono.just(Role.VIEWER));
        service = new LiveEventService(new MirroEventStream(listener, jsonMapper), boardAccessService);
    }

    /**
     * A client that stopped reading (say a laptop that went to sleep) must not hold up the shared feed: without
     * a per-client drop, the feed would stall on it and every other client would start losing events.
     */
    @Test
    void aClientThatStoppedReadingDoesNotCostTheOthersTheirEvents() {
        int count = 1_000;
        BaseSubscriber<ServerSentEvent<JsonNode>> stalled = new BaseSubscriber<>() {
            @Override
            protected void hookOnSubscribe(Subscription subscription) {
                subscription.request(1);
            }
        };
        service.boardEvents(boardId, userId).subscribe(stalled);

        StepVerifier.create(service.boardEvents(boardId, userId).filter(event -> event.event() != null))
                .then(() -> {
                    for (int i = 0; i < count; i++) {
                        payloads.tryEmitNext(versionEventFor(boardId));
                    }
                })
                .expectNextCount(count)
                .thenCancel()
                .verify(Duration.ofSeconds(10));
        stalled.dispose();
    }

    /** Events published while LISTEN was down are gone, so both streams tell the client to refetch. */
    @Test
    void whenListenIsBackBothStreamsSendResync() {
        Flux<ServerSentEvent<JsonNode>> both = Flux.merge(service.boardEvents(boardId, userId), service.notificationEvents(userId))
                .filter(event -> event.event() != null);

        StepVerifier.create(both)
                .then(() -> reconnects.tryEmitNext(2L))
                .assertNext(event -> {
                    assertThat(event.event()).isEqualTo("resync");
                    assertThat(event.data().path("reason").asString()).isEqualTo("events_missed");
                })
                .assertNext(event -> assertThat(event.event()).isEqualTo("resync"))
                .thenCancel()
                .verify(Duration.ofSeconds(5));
    }

    /** An open board needs only one stream: it also carries the caller's notifications, and nobody else's. */
    @Test
    void theBoardStreamAlsoCarriesTheCallersOwnNotifications() {
        UUID otherUser = UUID.randomUUID();
        UUID otherBoard = UUID.randomUUID();

        StepVerifier.create(service.boardEvents(boardId, userId).filter(event -> event.event() != null))
                .then(() -> {
                    payloads.tryEmitNext(notificationEventFor(otherUser));
                    payloads.tryEmitNext(versionEventFor(otherBoard));
                    payloads.tryEmitNext(notificationEventFor(userId));
                    payloads.tryEmitNext(versionEventFor(boardId));
                })
                .assertNext(event -> assertThat(event.event()).isEqualTo("notification"))
                .assertNext(event -> assertThat(event.event()).isEqualTo("version"))
                .thenCancel()
                .verify(Duration.ofSeconds(5));
    }

    private String notificationEventFor(UUID user) {
        return "{\"type\":\"notification\",\"boardId\":\"" + UUID.randomUUID() + "\",\"userId\":\"" + user
                + "\",\"data\":{\"notificationId\":\"" + UUID.randomUUID() + "\"}}";
    }

    private String versionEventFor(UUID board) {
        return "{\"type\":\"version\",\"boardId\":\"" + board + "\",\"userId\":null,\"data\":{\"boardId\":\"" + board + "\"}}";
    }
}
