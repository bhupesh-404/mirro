package com.mirro.common.events;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.common.TestDatabase;
import com.mirro.common.config.DatabaseProperties;
import com.mirro.common.persistence.TestPersistenceApplication;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.r2dbc.test.autoconfigure.DataR2dbcTest;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import reactor.core.Disposable;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;
import tools.jackson.databind.json.JsonMapper;

/** LISTEN/NOTIFY end to end against a real PostgreSQL. */
@DataR2dbcTest
@ContextConfiguration(classes = TestPersistenceApplication.class)
class PgEventsTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Autowired
    private DatabaseClient db;

    private PgEventListener listener;
    private PgEventPublisher publisher;
    private Disposable publishing;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.r2dbc.url", TestDatabase::r2dbcUrl);
        registry.add("spring.r2dbc.username", () -> TestDatabase.USER);
        registry.add("spring.r2dbc.password", () -> TestDatabase.PASSWORD);
    }

    @BeforeEach
    void listen() {
        DatabaseProperties database = new DatabaseProperties(
                "localhost", TestDatabase.port(), TestDatabase.NAME, TestDatabase.USER, TestDatabase.PASSWORD);
        listener = new PgEventListener(database, PgEventPublisher.EVENTS_CHANNEL);
        listener.start();
        publisher = new PgEventPublisher(db, jsonMapper);
    }

    @AfterEach
    void stop() {
        listener.stop();
        if (publishing != null) {
            publishing.dispose();
        }
    }

    @Test
    void aListenerReceivesThePublishedEventAsContractJson() {
        UUID boardId = UUID.randomUUID();

        StepVerifier.create(listener.payloads().map(payload -> jsonMapper.readValue(payload, MirroEvent.class)).take(1))
                // LISTEN starts asynchronously, so keep publishing until the first event arrives.
                .then(() -> publishing = Flux.interval(Duration.ofMillis(200))
                        .concatMap(tick -> publisher.publishVersion(boardId))
                        .subscribe())
                .assertNext(event -> {
                    assertThat(event.getType()).isEqualTo(EventType.VERSION);
                    assertThat(event.getBoardId()).isEqualTo(boardId);
                    assertThat(event.getUserId()).isNull();
                    assertThat(event.getData().path("boardId").asString()).isEqualTo(boardId.toString());
                })
                .expectComplete()
                .verify(Duration.ofSeconds(10));
    }

    /** Events sent while LISTEN was down are lost, so getting it back is announced for listeners to catch up. */
    @Test
    void announcesThatItListensAgainAfterTheConnectionWasKilled() {
        StepVerifier.create(listener.reconnects().take(1))
                // Kill the LISTEN connection until the listener has come back once (the first LISTEN may not be up yet).
                .then(() -> publishing = Flux.interval(Duration.ofMillis(300))
                        .concatMap(tick -> terminateBackendsListeningOn(PgEventPublisher.EVENTS_CHANNEL))
                        .subscribe())
                .expectNextCount(1)
                .expectComplete()
                .verify(Duration.ofSeconds(20));
    }

    @Test
    void announcesAJobWithItsBareIdOnTheJobsChannel() {
        DatabaseProperties database = new DatabaseProperties(
                "localhost", TestDatabase.port(), TestDatabase.NAME, TestDatabase.USER, TestDatabase.PASSWORD);
        PgEventListener jobs = new PgEventListener(database, PgEventPublisher.AI_JOBS_CHANNEL);
        jobs.start();
        UUID jobId = UUID.randomUUID();
        try {
            StepVerifier.create(jobs.payloads().take(1))
                    .then(() -> publishing = Flux.interval(Duration.ofMillis(200))
                            .concatMap(tick -> publisher.announceAiJob(jobId))
                            .subscribe())
                    .expectNext(jobId.toString())
                    .expectComplete()
                    .verify(Duration.ofSeconds(10));
        } finally {
            jobs.stop();
        }
    }

    private Mono<Long> terminateBackendsListeningOn(String channel) {
        return db.sql("SELECT count(pg_terminate_backend(pid)) AS killed FROM pg_stat_activity "
                        + "WHERE query = :listen AND pid <> pg_backend_pid()")
                .bind("listen", "LISTEN " + channel)
                .map(row -> row.get("killed", Long.class))
                .one();
    }
}
