package com.mirro.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.r2dbc.test.autoconfigure.DataR2dbcTest;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import reactor.core.publisher.Flux;
import reactor.test.StepVerifier;
import tools.jackson.databind.json.JsonMapper;

@DataR2dbcTest
class AiJobRepositoryTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Autowired
    private AiJobRepository aiJobRepository;
    @Autowired
    private DatabaseClient db;

    private TestRows.SeededBoard board;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        TestPersistenceApplication.databaseProperties(registry);
    }

    /** The claim takes the oldest queued job in the whole table, so each test starts from an empty queue. */
    @BeforeEach
    void emptyTheQueue() {
        StepVerifier.create(TestRows.execute(db, "UPDATE ai_jobs SET status = 'failed' WHERE status = 'queued'"))
                .expectNextCount(1)
                .verifyComplete();
        board = TestRows.newBoard(db);
    }

    @Test
    void twoConcurrentClaimersGetOneJobBetweenThem() {
        AiJob queued = save(queuedJob(Instant.now()));

        StepVerifier.create(Flux.merge(aiJobRepository.claimNext(), aiJobRepository.claimNext()).collectList())
                .assertNext(claimed -> {
                    assertThat(claimed).hasSize(1);
                    assertThat(claimed.getFirst().getId()).isEqualTo(queued.getId());
                    assertThat(claimed.getFirst().getStatus()).isEqualTo(AiJobStatus.RUNNING);
                    assertThat(claimed.getFirst().getStartedAt()).isNotNull();
                })
                .verifyComplete();
    }

    @Test
    void claimsTheOldestJobFirstAndNeverTheSameJobTwice() {
        AiJob older = save(queuedJob(Instant.now().minusSeconds(10)));
        AiJob newer = save(queuedJob(Instant.now()));

        StepVerifier.create(Flux.concat(aiJobRepository.claimNext(), aiJobRepository.claimNext(), aiJobRepository.claimNext())
                        .map(AiJob::getId))
                .expectNext(older.getId(), newer.getId())
                .verifyComplete();
    }

    @Test
    void readsBackTheJsonInputAndTheLowerCaseEnums() {
        AiJob queued = save(queuedJob(Instant.now()));

        StepVerifier.create(aiJobRepository.findByIdAndBoardId(queued.getId(), board.boardId()))
                .assertNext(job -> {
                    assertThat(job.getType()).isEqualTo(AiJobType.CLUSTER);
                    assertThat(job.getStatus()).isEqualTo(AiJobStatus.QUEUED);
                    assertThat(job.getInput().path("objectIds").get(0).asString()).isEqualTo("note-1");
                })
                .verifyComplete();
        StepVerifier.create(db.sql("SELECT type, status FROM ai_jobs WHERE id = :id").bind("id", queued.getId())
                        .map(row -> row.get("type", String.class) + "/" + row.get("status", String.class)).one())
                .expectNext("cluster/queued")
                .verifyComplete();
    }

    @Test
    void countsTheUsersJobsOfTheLastMinuteAndDay() {
        save(queuedJob(Instant.now()));
        save(queuedJob(Instant.now().minusSeconds(3600)));

        StepVerifier.create(aiJobRepository.countRecentByUser(board.userId()))
                .assertNext(counts -> {
                    assertThat(counts.getLastMinute()).isEqualTo(1);
                    assertThat(counts.getLastDay()).isEqualTo(2);
                })
                .verifyComplete();
    }

    @Test
    void findsOnlyJobsLeftRunningForMoreThanFiveMinutes() {
        AiJob abandoned = save(runningJob(Instant.now().minusSeconds(600)));
        AiJob working = save(runningJob(Instant.now().minusSeconds(30)));

        StepVerifier.create(aiJobRepository.findAbandoned()
                        .map(AiJob::getId)
                        .filter(id -> id.equals(abandoned.getId()) || id.equals(working.getId())))
                .expectNext(abandoned.getId())
                .verifyComplete();
    }

    @Test
    void claimingStampsTheJobAsJustTouched() {
        save(queuedJob(Instant.now().minusSeconds(120)));

        StepVerifier.create(aiJobRepository.claimNext())
                .assertNext(claimed -> assertThat(claimed.getUpdatedAt()).isAfter(Instant.now().minusSeconds(10)))
                .verifyComplete();
    }

    /** Startup: a job nobody saved for 30 s was interrupted; it runs again only if it never reached the engine. */
    @Test
    void atStartupRequeuesStaleJobsThatHadNotReachedTheEngineAndFailsTheOthers() {
        AiJob beforeApply = save(runningJob(Instant.now().minusSeconds(60), 30));
        AiJob afterApply = save(runningJob(Instant.now().minusSeconds(60), 70));
        AiJob live = save(runningJob(Instant.now().minusSeconds(5), 30));
        List<UUID> mine = List.of(beforeApply.getId(), afterApply.getId(), live.getId());

        StepVerifier.create(aiJobRepository.requeueStaleUnapplied(70).filter(job -> mine.contains(job.getId())))
                .assertNext(job -> {
                    assertThat(job.getId()).isEqualTo(beforeApply.getId());
                    assertThat(job.getStatus()).isEqualTo(AiJobStatus.QUEUED);
                    assertThat(job.getProgress()).isZero();
                    assertThat(job.getStage()).isEqualTo("Queued");
                    assertThat(job.getStartedAt()).isNull();
                })
                .verifyComplete();
        StepVerifier.create(aiJobRepository.failStaleApplied(70, "Worker stopped").filter(job -> mine.contains(job.getId())))
                .assertNext(job -> {
                    assertThat(job.getId()).isEqualTo(afterApply.getId());
                    assertThat(job.getStatus()).isEqualTo(AiJobStatus.FAILED);
                    assertThat(job.getProgress()).isEqualTo(70);
                    assertThat(job.getError()).isEqualTo("Worker stopped");
                    assertThat(job.getFinishedAt()).isNotNull();
                })
                .verifyComplete();
        StepVerifier.create(aiJobRepository.findById(live.getId()).map(AiJob::getStatus))
                .expectNext(AiJobStatus.RUNNING)
                .verifyComplete();
    }

    /** Shutdown: only the given jobs, and only while still running (one may have just finished). */
    @Test
    void atShutdownReleasesOnlyTheGivenJobsThatAreStillRunning() {
        AiJob beforeApply = save(runningJob(Instant.now(), 30));
        AiJob afterApply = save(runningJob(Instant.now(), 70));
        AiJob someoneElses = save(runningJob(Instant.now(), 30));
        AiJob justFinished = runningJob(Instant.now(), 100);
        justFinished.setStatus(AiJobStatus.SUCCEEDED);
        justFinished = save(justFinished);
        UUID[] ids = {beforeApply.getId(), afterApply.getId(), justFinished.getId()};

        StepVerifier.create(aiJobRepository.requeueUnapplied(ids, 70).map(AiJob::getId))
                .expectNext(beforeApply.getId())
                .verifyComplete();
        StepVerifier.create(aiJobRepository.failApplied(ids, 70, "Worker stopped").map(AiJob::getId))
                .expectNext(afterApply.getId())
                .verifyComplete();
        StepVerifier.create(aiJobRepository.findById(someoneElses.getId()).map(AiJob::getStatus))
                .expectNext(AiJobStatus.RUNNING)
                .verifyComplete();
        StepVerifier.create(aiJobRepository.findById(justFinished.getId()).map(AiJob::getStatus))
                .expectNext(AiJobStatus.SUCCEEDED)
                .verifyComplete();
    }

    private AiJob save(AiJob job) {
        return aiJobRepository.save(job).blockOptional().orElseThrow();
    }

    private AiJob queuedJob(Instant createdAt) {
        return new AiJob(null, board.boardId(), board.userId(), AiJobType.CLUSTER, AiJobStatus.QUEUED, 0, "Queued",
                jsonMapper.valueToTree(Map.of("type", "cluster", "objectIds", List.of("note-1", "note-2"))),
                null, null, null, createdAt, null, null, createdAt);
    }

    private AiJob runningJob(Instant startedAt) {
        return runningJob(startedAt, 30);
    }

    /** Started, and last saved, at {@code touchedAt}. */
    private AiJob runningJob(Instant touchedAt, int progress) {
        return new AiJob(null, board.boardId(), board.userId(), AiJobType.CLUSTER, AiJobStatus.RUNNING, progress, "Asking the AI",
                jsonMapper.valueToTree(Map.of("type", "cluster", "objectIds", List.of("note-1", "note-2"))),
                null, null, null, touchedAt, touchedAt, null, touchedAt);
    }
}
