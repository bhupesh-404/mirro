package com.mirro.worker;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.common.TestDatabase;
import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import com.mirro.worker.job.AiJobHandler;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The whole worker: a queued job is announced, claimed, run with the stub AI against a fake engine, and stored.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "mirro.internal.secret=test-only-internal-secret-0123456789",
        "mirro.ai.provider=stub"})
class WorkerFlowTest {

    private static final MockWebServer ENGINE = startEngine();

    @Autowired
    private AiJobRepository aiJobRepository;
    @Autowired
    private PgEventPublisher eventPublisher;
    @Autowired
    private DatabaseClient db;
    @Autowired
    private JsonMapper jsonMapper;
    @Autowired
    private List<AiJobHandler> features;

    @DynamicPropertySource
    static void environment(DynamicPropertyRegistry registry) {
        registry.add("mirro.database.port", TestDatabase::port);
        registry.add("mirro.internal.realtime-url", () -> ENGINE.url("/").toString());
    }

    @AfterAll
    static void stopEngine() throws IOException {
        ENGINE.shutdown();
    }

    /** The database no longer lists the job types, so a type without a feature must fail here, not on a user's board. */
    @Test
    void everyJobTypeHasExactlyOneFeature() {
        assertThat(features).extracting(AiJobHandler::type).containsExactlyInAnyOrder(AiJobType.values());
    }

    @Test
    void aQueuedClusterJobRunsToSuccessAndKeepsTheEnginesUndoData() throws InterruptedException {
        ENGINE.enqueue(json("{\"objects\":["
                + "{\"id\":\"n1\",\"type\":\"sticky\",\"x\":0,\"y\":0,\"w\":200,\"h\":200,\"z\":1,\"text\":\"Hiring plan\"},"
                + "{\"id\":\"n2\",\"type\":\"sticky\",\"x\":250,\"y\":0,\"w\":200,\"h\":200,\"z\":2,\"text\":\"Hiring budget\"},"
                + "{\"id\":\"n3\",\"type\":\"sticky\",\"x\":500,\"y\":0,\"w\":200,\"h\":200,\"z\":3,\"text\":\"Office party\"}]}"));
        ENGINE.enqueue(json("{\"created\":[\"f1\"],\"updated\":[\"n1\",\"n2\",\"n3\"],\"deleted\":[],"
                + "\"undoData\":{\"created\":[\"f1\"],\"updated\":{},\"deleted\":{}}}"));
        AiJob queued = aiJobRepository.save(clusterJob(List.of("n1", "n2", "n3"))).blockOptional().orElseThrow();

        eventPublisher.announceAiJob(queued.getId()).block();

        StepVerifier.create(finished(queued.getId()))
                .assertNext(job -> {
                    assertThat(job.getStatus()).isEqualTo(AiJobStatus.SUCCEEDED);
                    assertThat(job.getProgress()).isEqualTo(100);
                    assertThat(job.getStage()).isEqualTo("Done");
                    assertThat(job.getResult().path("themes").get(0).path("label").asString()).isEqualTo("Hiring");
                    assertThat(job.getResult().path("frameIds").size()).isEqualTo(2);
                    assertThat(job.getUndoData().path("created").get(0).asString()).isEqualTo("f1");
                    assertThat(job.getFinishedAt()).isNotNull();
                })
                .verifyComplete();

        assertThat(ENGINE.takeRequest(5, TimeUnit.SECONDS).getPath()).isEqualTo("/internal/boards/" + queued.getBoardId() + "/objects");
        RecordedRequest apply = ENGINE.takeRequest(5, TimeUnit.SECONDS);
        assertThat(apply.getPath()).isEqualTo("/internal/boards/" + queued.getBoardId() + "/ai/apply");
        JsonNode body = jsonMapper.readTree(apply.getBody().readUtf8());
        assertThat(body.path("jobId").asString()).isEqualTo(queued.getId().toString());
        assertThat(body.path("operations").size()).isEqualTo(2 + 3);
    }

    /** Polls the row until the worker has finished with it (or the verifier times out). */
    private Mono<AiJob> finished(UUID jobId) {
        return Mono.defer(() -> aiJobRepository.findById(jobId))
                .filter(job -> AiJobStatus.SUCCEEDED.equals(job.getStatus()) || AiJobStatus.FAILED.equals(job.getStatus()))
                .repeatWhenEmpty(attempts -> attempts.delayElements(Duration.ofMillis(200)).take(100));
    }

    private AiJob clusterJob(List<String> objectIds) {
        UUID userId = insertId("INSERT INTO users (email, name, password_hash) VALUES ('" + UUID.randomUUID()
                + "@test.mirro', 'Worker test', '!') RETURNING id");
        UUID workspaceId = insertId("INSERT INTO workspaces (name, owner_id) VALUES ('W', '" + userId + "') RETURNING id");
        UUID boardId = insertId("INSERT INTO boards (workspace_id, title, created_by) VALUES ('" + workspaceId + "', 'B', '"
                + userId + "') RETURNING id");
        JsonNode input = jsonMapper.valueToTree(Map.of("type", "cluster", "objectIds", objectIds));
        return new AiJob(null, boardId, userId, AiJobType.CLUSTER, AiJobStatus.QUEUED, 0, "Queued", input,
                null, null, null, Instant.now(), null, null, null);
    }

    private UUID insertId(String sql) {
        return db.sql(sql).map(row -> row.get("id", UUID.class)).one().blockOptional().orElseThrow();
    }

    private static MockResponse json(String body) {
        return new MockResponse().setResponseCode(200).setHeader("Content-Type", "application/json").setBody(body);
    }

    private static MockWebServer startEngine() {
        MockWebServer server = new MockWebServer();
        try {
            server.start();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return server;
    }
}
