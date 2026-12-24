package com.mirro.common.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.common.config.InternalProperties;
import com.mirro.common.error.ErrorCode;
import com.mirro.common.error.MirroException;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.common.realtime.dto.ObjectPatch;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;
import tools.jackson.databind.json.JsonMapper;

class RealtimeClientTest {

    private static final String SECRET = "test-internal-secret-0123456789abcdef";

    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private final UUID boardId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();
    private MockWebServer engine;
    private RealtimeClient client;

    @BeforeEach
    void startEngine() throws IOException {
        engine = new MockWebServer();
        engine.start();
        client = new RealtimeClient(WebClient.builder(), new InternalProperties(SECRET, engine.url("/").toString()));
        client.init();
    }

    @AfterEach
    void stopEngine() throws IOException {
        client.close();
        engine.shutdown();
    }

    /**
     * Graders write from many users at once. With at most 100 connections, the calls beyond that must wait for
     * a free connection rather than fail; every call gets through.
     */
    @Test
    void handlesMoreConcurrentCallsThanConnectionsWithoutRejectingAny() {
        int calls = 150;
        for (int i = 0; i < calls; i++) {
            engine.enqueue(new MockResponse().setResponseCode(200).setHeader("Content-Type", "application/json")
                    .setBody("{\"objects\":[]}").setHeadersDelay(300, TimeUnit.MILLISECONDS));
        }

        StepVerifier.create(Flux.range(0, calls).flatMap(call -> client.listObjects(boardId).count(), calls))
                .expectNextCount(calls)
                .expectComplete()
                .verify(Duration.ofSeconds(30));
        assertThat(engine.getRequestCount()).isEqualTo(calls);
    }

    /**
     * Node closes a keep-alive connection after 5 s idle. A request sent on such a socket just as it closes
     * fails with a premature close (a 502), so a connection idle for 4 s is not reused but replaced.
     */
    @Test
    void doesNotReuseAConnectionLeftIdleLongerThanTheEnginesKeepAlive() throws InterruptedException {
        respond(200, "{\"objects\":[]}");
        respond(200, "{\"objects\":[]}");
        respond(200, "{\"objects\":[]}");

        StepVerifier.create(client.listObjects(boardId).count()
                        // A short pause lets the first connection go back to the pool before it is wanted again.
                        .then(Mono.delay(Duration.ofMillis(300)))
                        .then(client.listObjects(boardId).count())
                        .then(Mono.delay(RealtimeClient.MAX_IDLE_TIME.plusMillis(500)))
                        .then(client.listObjects(boardId).count()))
                .expectNext(0L)
                .expectComplete()
                .verify(Duration.ofSeconds(15));

        assertThat(takeRequest().getSequenceNumber()).as("first request on a new connection").isZero();
        assertThat(takeRequest().getSequenceNumber()).as("a request soon after reuses it").isEqualTo(1);
        assertThat(takeRequest().getSequenceNumber()).as("after the idle time, a new connection").isZero();
    }

    @Test
    void sendsTheSecretAndReturnsTheObjectsOneByOne() throws InterruptedException {
        respond(200, "{\"objects\":[{\"id\":\"a\",\"type\":\"sticky\"},{\"id\":\"b\",\"type\":\"rect\",\"custom\":true}]}");

        StepVerifier.create(client.listObjects(boardId).map(object -> object.path("id").asString()))
                .expectNext("a", "b")
                .verifyComplete();
        RecordedRequest request = takeRequest();
        assertThat(request.getPath()).isEqualTo("/internal/boards/" + boardId + "/objects");
        assertThat(request.getHeader("X-Internal-Secret")).isEqualTo(SECRET);
    }

    @Test
    void deleteCarriesTheUserIdInItsBody() throws InterruptedException {
        engine.enqueue(new MockResponse().setResponseCode(204));

        StepVerifier.create(client.deleteObject(boardId, "obj-1", userId)).verifyComplete();
        RecordedRequest request = takeRequest();
        assertThat(request.getMethod()).isEqualTo("DELETE");
        assertThat(jsonMapper.readTree(request.getBody().readUtf8()).path("userId").asString()).isEqualTo(userId.toString());
    }

    @Test
    void deletingABoardTellsTheEngineToDropItsDocument() throws InterruptedException {
        engine.enqueue(new MockResponse().setResponseCode(204));

        StepVerifier.create(client.deleteBoard(boardId)).verifyComplete();
        RecordedRequest request = takeRequest();
        assertThat(request.getMethod()).isEqualTo("DELETE");
        assertThat(request.getPath()).isEqualTo("/internal/boards/" + boardId);
    }

    /** A job whose apply call failed has no undo data; the engine's "undo unavailable" is a conflict, not a 502. */
    @Test
    void anUndoWithoutUndoDataThatTheEngineCannotDoIsAConflict() throws InterruptedException {
        respond(409, "{\"error\":\"undo_unavailable\",\"message\":\"No undo manager or undo data for this job\"}");

        StepVerifier.create(client.undoAi(boardId, UUID.randomUUID(), null))
                .expectErrorSatisfies(error -> assertDomainError(error, ErrorCode.CONFLICT, "No undo manager or undo data for this job"))
                .verify();
        assertThat(jsonMapper.readTree(takeRequest().getBody().readUtf8()).path("undoData").isNull()).isTrue();
    }

    @Test
    void appliesAiOperationsInOneCallAndReturnsTheUndoData() throws InterruptedException {
        respond(200, "{\"created\":[],\"updated\":[\"n1\"],\"deleted\":[],\"undoData\":{\"updated\":{\"n1\":{}}}}");
        UUID jobId = UUID.randomUUID();
        AiOperation move = new AiOperation(AiOperation.UPDATE, "n1", null, new ObjectPatch(40.0, 60.0, "f1"));

        StepVerifier.create(client.applyAi(boardId, jobId, List.of(move)))
                .assertNext(applied -> assertThat(applied.getUndoData().has("updated")).isTrue())
                .verifyComplete();
        String body = takeRequest().getBody().readUtf8();
        assertThat(jsonMapper.readTree(body).path("jobId").asString()).isEqualTo(jobId.toString());
        assertThat(jsonMapper.readTree(body).path("operations").get(0).path("patch").path("frameId").asString()).isEqualTo("f1");
        assertThat(body).doesNotContain("\"object\"");
    }

    @Test
    void readsTheVersionIdAsANumber() {
        respond(200, "{\"id\":42}");

        StepVerifier.create(client.createVersion(boardId, userId, "Before workshop"))
                .expectNext(42L)
                .verifyComplete();
    }

    @Test
    void mapsEngineValidationErrorsToBadRequestWithTheEngineMessage() {
        respond(400, "{\"error\":\"bad_request\",\"message\":\"x must be a number\"}");

        StepVerifier.create(client.createObject(boardId, userId, jsonMapper.createObjectNode()))
                .expectErrorSatisfies(error -> assertDomainError(error, ErrorCode.BAD_REQUEST, "x must be a number"))
                .verify();
    }

    @Test
    void mapsAMissingObjectToNotFound() {
        respond(404, "{\"error\":\"not_found\",\"message\":\"Object not found\"}");

        StepVerifier.create(client.updateObject(boardId, "gone", userId, jsonMapper.createObjectNode()))
                .expectErrorSatisfies(error -> assertDomainError(error, ErrorCode.NOT_FOUND, "Object not found"))
                .verify();
    }

    @Test
    void mapsAnEngineFailureToBadGateway() {
        respond(500, "oops");

        StepVerifier.create(client.listObjects(boardId))
                .expectErrorSatisfies(error -> assertDomainError(error, ErrorCode.BAD_GATEWAY, "Realtime engine answered 500"))
                .verify();
    }

    @Test
    void mapsAnUnreachableEngineToBadGateway() throws IOException {
        engine.shutdown();

        StepVerifier.create(client.listObjects(boardId))
                .expectErrorSatisfies(error -> assertDomainError(error, ErrorCode.BAD_GATEWAY, "Realtime engine is unreachable"))
                .verify();
    }

    private void respond(int status, String body) {
        engine.enqueue(new MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(body));
    }

    private RecordedRequest takeRequest() throws InterruptedException {
        return engine.takeRequest(5, TimeUnit.SECONDS);
    }

    private static void assertDomainError(Throwable error, ErrorCode code, String message) {
        assertThat(error).isInstanceOf(MirroException.class).hasMessage(message);
        assertThat(((MirroException) error).errorCode()).isEqualTo(code);
    }
}
