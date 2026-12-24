package com.mirro.api.ai;

import static java.util.Objects.isNull;

import com.mirro.api.board.BoardAccessService;
import com.mirro.common.ai.AiJobProgress;
import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.config.AiProperties;
import com.mirro.common.error.ErrorCode;
import com.mirro.common.error.MirroException;
import com.mirro.common.events.CommentAction;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.persistence.RecentJobCounts;
import com.mirro.common.persistence.SystemUsers;
import com.mirro.common.realtime.RealtimeClient;
import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Queues AI jobs for the worker and undoes finished ones. The work itself happens in the worker. */
@Service
@RequiredArgsConstructor
public class AiJobService {

    static final String QUEUED_STAGE = "Queued";

    private final AiJobRepository aiJobRepository;
    private final AiJobReadRepository aiJobReadRepository;
    private final CommentRepository commentRepository;
    private final BoardAccessService boardAccessService;
    private final RealtimeClient realtimeClient;
    private final PgEventPublisher eventPublisher;
    private final AiProperties aiProperties;
    private final JsonMapper jsonMapper;

    /**
     * Inserts the job and wakes the worker with {@code pg_notify('mirro_ai_jobs', id)}. Both happen in one
     * transaction, so the worker is only woken once the row is committed and can be claimed. The user's requests
     * take turns (an advisory lock held until commit), so parallel requests cannot all pass the rate limit.
     */
    @Transactional
    public Mono<AiJobCreatedResDto> create(UUID boardId, UUID userId, AiJobRequestDto request) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .then(Mono.fromCallable(() -> validatedInput(request)))
                .delayUntil(input -> aiJobRepository.lockJobRequestsOf(userId))
                .delayUntil(input -> checkRateLimit(userId))
                .map(input -> newJob(boardId, userId, request.getType(), input))
                .flatMap(aiJobRepository::save)
                .delayUntil(job -> eventPublisher.announceAiJob(job.getId()))
                .delayUntil(eventPublisher::publishAiJob)
                .map(job -> new AiJobCreatedResDto(job.getId(), job.getType(), job.getStatus()));
    }

    public Flux<AiJobResDto> list(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(aiJobReadRepository.findLatestByBoard(boardId));
    }

    public Mono<AiJobResDto> get(UUID boardId, UUID jobId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .then(aiJobReadRepository.findView(jobId, boardId))
                .switchIfEmpty(Mono.error(MirroException.notFound("AI job not found")));
    }

    /**
     * A succeeded job can be undone, and so can a board-editing job that failed at or after the apply step
     * ({@link #mayHaveChangedTheBoard}): its change may have reached the board without the worker hearing back.
     * For such a job there is usually no undo data, so the engine relies on its in-memory undo manager and
     * answers 409 when it has none; that becomes a 409 telling the user there is nothing to undo.
     */
    public Mono<UndoResDto> undo(UUID boardId, UUID jobId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .then(aiJobRepository.findByIdAndBoardId(jobId, boardId))
                .switchIfEmpty(Mono.error(MirroException.notFound("AI job not found")))
                .filter(AiJobService::isUndoable)
                .switchIfEmpty(Mono.error(MirroException.conflict("Only a finished AI change can be undone")))
                .delayUntil(this::revertEffects)
                .doOnNext(job -> {
                    job.setStatus(AiJobStatus.UNDONE);
                    job.setUpdatedAt(Instant.now());
                })
                .flatMap(aiJobRepository::save)
                .delayUntil(eventPublisher::publishAiJob)
                .thenReturn(new UndoResDto(true));
    }

    static boolean isUndoable(AiJob job) {
        return AiJobStatus.SUCCEEDED.equals(job.getStatus()) || mayHaveChangedTheBoard(job);
    }

    /**
     * Failed at or after the moment the worker sent its result to the engine. Critique jobs are excluded: they
     * only add comments, in one transaction, so a failed critique left nothing behind.
     */
    static boolean mayHaveChangedTheBoard(AiJob job) {
        return AiJobStatus.FAILED.equals(job.getStatus())
                && !AiJobType.CRITIQUE.equals(job.getType())
                && job.getProgress() != null
                && job.getProgress() >= AiJobProgress.APPLYING;
    }

    /** A critique only added comments, so undoing it deletes them; every other job changed the board document. */
    private Mono<Void> revertEffects(AiJob job) {
        if (AiJobType.CRITIQUE.equals(job.getType())) {
            return deleteAiComments(job);
        }
        return realtimeClient.undoAi(job.getBoardId(), job.getId(), job.getUndoData())
                .onErrorMap(AiJobService::isConflict, error -> MirroException.conflict(
                        "There is nothing to undo: this AI change is not on the board, or can no longer be undone automatically"));
    }

    private static boolean isConflict(Throwable error) {
        return error instanceof MirroException failure && ErrorCode.CONFLICT.equals(failure.errorCode());
    }

    private Mono<Void> deleteAiComments(AiJob job) {
        UUID[] commentIds = jsonMapper.treeToValue(job.getResult().path("commentIds"), UUID[].class);
        return commentRepository.deleteByAuthor(job.getBoardId(), SystemUsers.MIRRO_AI, commentIds)
                .concatMap(comment -> eventPublisher.publishComment(
                        comment.getBoardId(), comment.getId(), comment.getObjectId(), CommentAction.DELETED))
                .then();
    }

    private Mono<Void> checkRateLimit(UUID userId) {
        return aiJobRepository.countRecentByUser(userId)
                .filter(this::isWithinLimits)
                .switchIfEmpty(Mono.error(MirroException.rateLimited("Too many AI requests. Try again later.")))
                .then();
    }

    private boolean isWithinLimits(RecentJobCounts counts) {
        return counts.getLastMinute() < aiProperties.ratePerMinute() && counts.getLastDay() < aiProperties.ratePerDay();
    }

    /** The fields each job type needs (contract 5.6); throws bad_request when one is missing. */
    private JsonNode validatedInput(AiJobRequestDto request) {
        switch (request.getType()) {
            case CLUSTER -> {
                if (isNull(request.getObjectIds()) || request.getObjectIds().stream().distinct().count() < 2) {
                    throw MirroException.badRequest("Select at least 2 sticky notes to cluster");
                }
            }
            case DIAGRAM -> {
                if (StringUtils.isBlank(request.getPrompt())) {
                    throw MirroException.badRequest("Describe the diagram in prompt");
                }
            }
            case SUMMARY, CRITIQUE -> {
                // These read the whole board and need no input.
            }
        }
        return jsonMapper.valueToTree(request);
    }

    private static AiJob newJob(UUID boardId, UUID userId, AiJobType type, JsonNode input) {
        Instant now = Instant.now();
        return new AiJob(null, boardId, userId, type, AiJobStatus.QUEUED, 0, QUEUED_STAGE, input,
                null, null, null, now, null, null, now);
    }
}
