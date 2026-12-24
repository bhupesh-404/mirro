package com.mirro.worker.job;

import com.mirro.common.events.CommentAction;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.Comment;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.persistence.SystemUsers;
import com.mirro.common.realtime.RealtimeClient;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Carries out a plan: the only step of a job that writes. */
@Component
@RequiredArgsConstructor
class PlanApplier {

    private final RealtimeClient realtimeClient;
    private final CommentRepository commentRepository;
    private final PgEventPublisher eventPublisher;
    private final TransactionalOperator transactionalOperator;

    Mono<JobOutcome> apply(AiJob job, JobPlan plan) {
        return switch (plan) {
            case JobPlan.BoardEdit edit -> applyEdit(job, edit);
            case JobPlan.AiComments comments -> postComments(job, comments);
        };
    }

    /**
     * One {@code ai/apply} call: the engine runs every operation in one transaction (origin {@code ai:<jobId>}),
     * so the change reaches browsers at once and undoes as one step. Not retried: the call is not idempotent.
     */
    private Mono<JobOutcome> applyEdit(AiJob job, JobPlan.BoardEdit edit) {
        return realtimeClient.applyAi(job.getBoardId(), job.getId(), edit.operations())
                .map(applied -> new JobOutcome(edit.result(), applied.getUndoData()));
    }

    /**
     * All comments in one transaction: if one fails, none stays behind on a failed job that nobody could undo.
     * Their events are sent by Postgres on commit.
     */
    private Mono<JobOutcome> postComments(AiJob job, JobPlan.AiComments plan) {
        return Flux.fromIterable(plan.comments())
                .map(draft -> new Comment(null, job.getBoardId(), draft.objectId(), null, SystemUsers.MIRRO_AI,
                        draft.body(), List.of(), false, Instant.now()))
                .concatMap(commentRepository::save)
                .delayUntil(saved -> eventPublisher.publishComment(
                        saved.getBoardId(), saved.getId(), saved.getObjectId(), CommentAction.CREATED))
                .map(Comment::getId)
                .collectList()
                .as(transactionalOperator::transactional)
                .map(commentIds -> new JobOutcome(new JobResults.Critique(commentIds), null));
    }
}
