package com.mirro.api.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import com.mirro.common.persistence.Comment;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.persistence.SystemUsers;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.databind.JsonNode;

class AiJobApiTest extends ApiTestBase {

    @Autowired
    private AiJobRepository aiJobRepository;
    @Autowired
    private CommentRepository commentRepository;

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void anEditorQueuesAJobAndEveryoneCanFollowIt() {
        JsonNode created = json(post(board.getEditorToken(), Map.of("type", "summary"), "/api/boards/{id}/ai/jobs", board.getBoardId())
                .expectStatus().isAccepted());

        String jobId = created.path("id").asString();
        assertThat(created.path("type").asString()).isEqualTo("summary");
        assertThat(created.path("status").asString()).isEqualTo("queued");
        get(board.getViewerToken(), "/api/boards/{id}/ai/jobs", board.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$[0].id").isEqualTo(jobId)
                .jsonPath("$[0].userName").isEqualTo("Eval Editor")
                .jsonPath("$[0].progress").isEqualTo(0);
        get(board.getViewerToken(), "/api/boards/{id}/ai/jobs/{jobId}", board.getBoardId(), jobId)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.status").isEqualTo("queued");
    }

    @Test
    void theRequestIsStoredAsTheJobsInput() {
        String jobId = queue(Map.of("type", "diagram", "prompt", "URL shortener", "x", 100, "y", -50));

        AiJob job = aiJobRepository.findById(UUID.fromString(jobId)).blockOptional().orElseThrow();
        assertThat(job.getInput().path("prompt").asString()).isEqualTo("URL shortener");
        assertThat(job.getInput().path("x").asDouble()).isEqualTo(100.0);
        assertThat(job.getInput().has("objectIds")).isFalse();
    }

    @Test
    void viewersAndCommentersCannotRunTheAi() {
        expectError(post(board.getViewerToken(), Map.of("type", "summary"), "/api/boards/{id}/ai/jobs", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
        expectError(post(board.getCommenterToken(), Map.of("type", "summary"), "/api/boards/{id}/ai/jobs", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
    }

    @Test
    void eachTypeChecksItsInput() {
        expectError(post(board.getEditorToken(), Map.of("type", "cluster", "objectIds", List.of("a")), "/api/boards/{id}/ai/jobs",
                board.getBoardId()), HttpStatus.BAD_REQUEST, "bad_request");
        expectError(post(board.getEditorToken(), Map.of("type", "diagram", "prompt", " "), "/api/boards/{id}/ai/jobs",
                board.getBoardId()), HttpStatus.BAD_REQUEST, "bad_request");
        expectError(post(board.getEditorToken(), Map.of("type", "poem"), "/api/boards/{id}/ai/jobs", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
    }

    /** The test context allows 3 jobs per user per minute. */
    @Test
    void theFourthJobInAMinuteIsRateLimited() {
        for (int i = 0; i < 3; i++) {
            queue(Map.of("type", "summary"));
        }

        expectError(post(board.getEditorToken(), Map.of("type", "summary"), "/api/boards/{id}/ai/jobs", board.getBoardId()),
                HttpStatus.TOO_MANY_REQUESTS, "rate_limited");
        post(board.getOwnerToken(), Map.of("type", "summary"), "/api/boards/{id}/ai/jobs", board.getBoardId())
                .expectStatus().isAccepted();
    }

    @Test
    void undoSendsTheStoredUndoDataToTheEngine() {
        AiJob job = finishedJob(AiJobType.CLUSTER, jsonMapper.readTree("{\"created\":[\"f1\"],\"updated\":{},\"deleted\":{}}"), null);
        ENGINE.respond(200, "{\"undone\":true}");

        post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(), job.getId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.undone").isEqualTo(true);

        var request = ENGINE.takeRequest();
        assertThat(request.getPath()).isEqualTo("/internal/boards/" + board.getBoardId() + "/ai/undo");
        JsonNode body = jsonMapper.readTree(request.getBody().readUtf8());
        assertThat(body.path("jobId").asString()).isEqualTo(job.getId().toString());
        assertThat(body.path("undoData")).isEqualTo(job.getUndoData());
        assertThat(aiJobRepository.findById(job.getId()).blockOptional().orElseThrow().getStatus()).isEqualTo(AiJobStatus.UNDONE);
    }

    @Test
    void onlyASucceededJobCanBeUndone() {
        String jobId = queue(Map.of("type", "summary"));

        expectError(post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(), jobId),
                HttpStatus.CONFLICT, "conflict");
        ENGINE.assertNotCalled();
    }

    @Test
    void undoingACritiqueDeletesTheAiCommentsWithoutTouchingTheBoard() {
        Comment aiComment = commentRepository.save(new Comment(null, board.getBoardId(), "obj-1", null, SystemUsers.MIRRO_AI,
                "Who owns this?", List.of(), false, Instant.now())).blockOptional().orElseThrow();
        AiJob job = finishedJob(AiJobType.CRITIQUE, null,
                jsonMapper.valueToTree(Map.of("commentIds", List.of(aiComment.getId()))));

        post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(), job.getId())
                .expectStatus().isOk();

        assertThat(commentRepository.existsById(aiComment.getId()).block()).isFalse();
        ENGINE.assertNotCalled();
    }

    @Test
    void anUnknownJobIsNotFound() {
        expectError(get(board.getViewerToken(), "/api/boards/{id}/ai/jobs/{jobId}", board.getBoardId(), UUID.randomUUID()),
                HttpStatus.NOT_FOUND, "not_found");
    }

    /** The worker may lose the engine's answer after the change landed: the job is failed, yet undoable. */
    @Test
    void aJobThatFailedWhilePlacingItsResultCanStillBeUndone() {
        AiJob job = failedJob(AiJobType.DIAGRAM, 70);
        ENGINE.respond(200, "{\"undone\":true}");

        post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(), job.getId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.undone").isEqualTo(true);

        JsonNode body = jsonMapper.readTree(ENGINE.takeRequest().getBody().readUtf8());
        assertThat(body.path("jobId").asString()).isEqualTo(job.getId().toString());
        assertThat(body.path("undoData").isNull()).isTrue();
        assertThat(aiJobRepository.findById(job.getId()).blockOptional().orElseThrow().getStatus()).isEqualTo(AiJobStatus.UNDONE);
    }

    @Test
    void aJobThatFailedBeforeReachingTheEngineHasNothingToUndo() {
        AiJob beforeApply = failedJob(AiJobType.CLUSTER, 30);
        AiJob critique = failedJob(AiJobType.CRITIQUE, 70);

        expectError(post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(),
                beforeApply.getId()), HttpStatus.CONFLICT, "conflict");
        expectError(post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(),
                critique.getId()), HttpStatus.CONFLICT, "conflict");
        ENGINE.assertNotCalled();
    }

    /** The engine answers 409 when it has neither its undo manager nor undo data for the job. */
    @Test
    void whenTheEngineCannotUndoTheUserGetsAConflictAndTheJobStaysFailed() {
        AiJob job = failedJob(AiJobType.SUMMARY, 70);
        ENGINE.respond(409, "{\"error\":\"undo_unavailable\",\"message\":\"No undo manager or undo data for this job\"}");

        post(board.getEditorToken(), Map.of(), "/api/boards/{id}/ai/jobs/{jobId}/undo", board.getBoardId(), job.getId())
                .expectStatus().isEqualTo(HttpStatus.CONFLICT)
                .expectBody()
                .jsonPath("$.error").isEqualTo("conflict")
                .jsonPath("$.message").value(message -> assertThat((String) message).startsWith("There is nothing to undo"));

        assertThat(aiJobRepository.findById(job.getId()).blockOptional().orElseThrow().getStatus()).isEqualTo(AiJobStatus.FAILED);
    }

    /** The test context allows 3 jobs per user per minute; parallel requests must not all slip under it. */
    @Test
    void parallelRequestsCannotOutrunTheRateLimit() {
        List<Integer> statuses = Flux.range(0, 8)
                .flatMap(attempt -> Mono.fromCallable(() -> post(board.getEditorToken(), Map.of("type", "summary"),
                                        "/api/boards/{id}/ai/jobs", board.getBoardId())
                                .expectBody(String.class).returnResult().getStatus().value())
                        .subscribeOn(Schedulers.boundedElastic()), 8)
                .collectList()
                .block(Duration.ofSeconds(30));

        assertThat(statuses).filteredOn(status -> status == HttpStatus.ACCEPTED.value()).hasSize(3);
        assertThat(statuses).filteredOn(status -> status == HttpStatus.TOO_MANY_REQUESTS.value()).hasSize(5);
    }

    private String queue(Map<String, Object> request) {
        return json(post(board.getEditorToken(), request, "/api/boards/{id}/ai/jobs", board.getBoardId())
                .expectStatus().isAccepted()).path("id").asString();
    }

    /** A job as the worker leaves it after success. */
    private AiJob finishedJob(AiJobType type, JsonNode undoData, JsonNode result) {
        AiJob job = aiJobRepository.findById(UUID.fromString(queue(Map.of("type", type.value(), "objectIds", List.of("a", "b"),
                "prompt", "x")))).blockOptional().orElseThrow();
        job.setStatus(AiJobStatus.SUCCEEDED);
        job.setProgress(100);
        job.setUndoData(undoData);
        job.setResult(result);
        return aiJobRepository.save(job).blockOptional().orElseThrow();
    }

    /** A job the worker failed at {@code progress} (70 = it had started placing the result on the board). */
    private AiJob failedJob(AiJobType type, int progress) {
        AiJob job = aiJobRepository.findById(UUID.fromString(queue(Map.of("type", type.value(), "objectIds", List.of("a", "b"),
                "prompt", "x")))).blockOptional().orElseThrow();
        job.setStatus(AiJobStatus.FAILED);
        job.setProgress(progress);
        job.setStage("Failed");
        job.setError("Realtime engine is unreachable");
        return aiJobRepository.save(job).blockOptional().orElseThrow();
    }
}
