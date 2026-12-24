package com.mirro.worker.job;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.error.MirroException;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.board.BoardReader;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * Runs one claimed job: read the board, ask the AI, place the result, store it. Progress is published at
 * each stage. Any failure marks the job failed with a short message; it never escapes to the dispatcher.
 */
@Component
public class AiJobProcessor {

    private static final Logger LOG = LoggerFactory.getLogger(AiJobProcessor.class);

    private final Map<AiJobType, AiJobHandler> handlers = new EnumMap<>(AiJobType.class);
    private final BoardReader boardReader;
    private final JobProgress progress;
    private final PlanApplier planApplier;

    public AiJobProcessor(List<AiJobHandler> handlers, BoardReader boardReader, JobProgress progress, PlanApplier planApplier) {
        handlers.forEach(handler -> this.handlers.put(handler.type(), handler));
        this.boardReader = boardReader;
        this.progress = progress;
        this.planApplier = planApplier;
    }

    public Mono<AiJob> process(AiJob job) {
        LOG.info("AI job {} ({}) started on board {}", job.getId(), job.getType().value(), job.getBoardId());
        return progress.advance(job, JobStage.READING_BOARD)
                .then(boardReader.read(job.getBoardId()))
                .delayUntil(board -> progress.advance(job, JobStage.ASKING_AI))
                .flatMap(board -> handlers.get(job.getType()).plan(job, board))
                .delayUntil(plan -> progress.advance(job, JobStage.PLACING_SHAPES))
                .flatMap(plan -> planApplier.apply(job, plan))
                .flatMap(outcome -> progress.succeed(job, outcome))
                .doOnNext(done -> LOG.info("AI job {} succeeded", job.getId()))
                .onErrorResume(error -> fail(job, error));
    }

    private Mono<AiJob> fail(AiJob job, Throwable error) {
        LOG.warn("AI job {} failed: {}", job.getId(), error.toString());
        return progress.fail(job, userMessage(error));
    }

    /** Our own failures carry a message written for users; anything else stays vague and is in the log. */
    static String userMessage(Throwable error) {
        return switch (error) {
            case AiFailure failure -> failure.getMessage();
            case MirroException failure -> failure.getMessage();
            default -> "Unexpected error while running the job";
        };
    }
}
