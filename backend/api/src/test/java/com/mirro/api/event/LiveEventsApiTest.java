package com.mirro.api.event;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import com.mirro.common.events.CommentAction;
import com.mirro.common.events.PgEventPublisher;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import reactor.core.Disposable;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

class LiveEventsApiTest extends ApiTestBase {

    private static final ParameterizedTypeReference<ServerSentEvent<String>> SSE = new ParameterizedTypeReference<>() {
    };

    @Autowired
    private PgEventPublisher eventPublisher;

    private EvalSessionResDto board;
    private Disposable publishing;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @AfterEach
    void stopPublishing() {
        if (publishing != null) {
            publishing.dispose();
        }
    }

    @Test
    void theBoardStreamDeliversAPublishedEventToATokenInTheQueryString() {
        Flux<ServerSentEvent<String>> stream = client.get()
                .uri("/api/boards/{id}/events?access_token={token}", board.getBoardId(), board.getViewerToken())
                .accept(MediaType.TEXT_EVENT_STREAM)
                .exchange()
                .expectStatus().isOk()
                .expectHeader().contentTypeCompatibleWith(MediaType.TEXT_EVENT_STREAM)
                .returnResult(SSE)
                .getResponseBody();

        StepVerifier.create(stream)
                .assertNext(first -> assertThat(first.comment()).isEqualToIgnoringWhitespace("ping"))
                .then(() -> publishRepeatedly(eventPublisher.publishVersion(board.getBoardId())))
                .assertNext(event -> {
                    assertThat(event.event()).isEqualTo("version");
                    assertThat(event.data()).contains(board.getBoardId().toString());
                })
                .thenCancel()
                .verify(Duration.ofSeconds(10));
    }

    @Test
    void theBoardStreamSkipsOtherBoardsEvents() {
        Flux<ServerSentEvent<String>> stream = client.get().uri("/api/boards/{id}/events", board.getBoardId())
                .headers(headers -> headers.setBearerAuth(board.getViewerToken()))
                .exchange()
                .expectStatus().isOk()
                .returnResult(SSE)
                .getResponseBody()
                .filter(event -> event.event() != null);

        StepVerifier.create(stream)
                .then(() -> publishRepeatedly(eventPublisher.publishVersion(UUID.randomUUID())
                        .then(eventPublisher.publishComment(board.getBoardId(), UUID.randomUUID(), "obj-1",
                                CommentAction.CREATED))))
                .assertNext(event -> {
                    assertThat(event.event()).isEqualTo("comment");
                    assertThat(event.data()).contains("\"action\":\"created\"");
                })
                .thenCancel()
                .verify(Duration.ofSeconds(10));
    }

    @Test
    void theNotificationStreamOnlyCarriesTheUsersOwnNotifications() {
        UUID viewerId = userIdOf(board.getViewerToken());
        UUID notificationId = UUID.randomUUID();
        Flux<ServerSentEvent<String>> stream = client.get().uri("/api/notifications/stream?access_token={token}", board.getViewerToken())
                .exchange()
                .expectStatus().isOk()
                .returnResult(SSE)
                .getResponseBody()
                .filter(event -> event.event() != null);

        StepVerifier.create(stream)
                .then(() -> publishRepeatedly(eventPublisher.publishNotification(UUID.randomUUID(), board.getBoardId(), UUID.randomUUID())
                        .then(eventPublisher.publishNotification(viewerId, board.getBoardId(), notificationId))))
                .assertNext(event -> {
                    assertThat(event.event()).isEqualTo("notification");
                    assertThat(event.data()).contains(notificationId.toString());
                })
                .thenCancel()
                .verify(Duration.ofSeconds(10));
    }

    /** On the wire the keep-alive is the contract's exact comment line; SSE readers strip the space, so read raw bytes. */
    @Test
    void theFirstLineIsAPingComment() {
        Flux<String> raw = client.get().uri("/api/notifications/stream?access_token={token}", board.getViewerToken())
                .exchange()
                .expectStatus().isOk()
                .returnResult(DataBuffer.class)
                .getResponseBody()
                .map(buffer -> buffer.toString(StandardCharsets.UTF_8));

        StepVerifier.create(raw)
                .assertNext(chunk -> assertThat(chunk).startsWith(": ping\n"))
                .thenCancel()
                .verify(Duration.ofSeconds(10));
    }

    @Test
    void streamsNeedAToken() {
        expectError(client.get().uri("/api/boards/{id}/events", board.getBoardId()).exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
        expectError(client.get().uri("/api/notifications/stream").exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void someoneOutsideTheBoardCannotListen() {
        String outsider = signup("Outsider").getToken();

        expectError(client.get().uri("/api/boards/{id}/events?access_token={token}", board.getBoardId(), outsider).exchange(),
                HttpStatus.FORBIDDEN, "forbidden");
    }

    /** The server subscribes to the event feed asynchronously, so publish until the stream has seen one. */
    private void publishRepeatedly(Mono<Void> publish) {
        publishing = Flux.interval(Duration.ofMillis(200)).concatMap(tick -> publish).subscribe();
    }
}
