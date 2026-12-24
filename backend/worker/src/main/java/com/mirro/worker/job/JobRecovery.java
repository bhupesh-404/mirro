package com.mirro.worker.job;

import com.mirro.common.ai.AiJobProgress;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import java.util.Collection;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;

/**
 * Puts jobs right that a stopping worker left "running", so nobody waits for the 5-minute sweep. A job that had
 * not reached the engine ({@link AiJobProgress#APPLYING}) goes back to the queue and simply runs again. One that
 * may have reached it is failed instead: running it twice would draw everything twice, and a failed job at that
 * stage can still be undone. Every change is announced like normal progress, so open browsers update.
 */
@Component
@RequiredArgsConstructor
class JobRecovery {

    static final String INTERRUPTED_MESSAGE =
            "The AI worker restarted while placing the result. If it reached the board you can undo it; otherwise run it again.";

    private final AiJobRepository aiJobRepository;
    private final PgEventPublisher eventPublisher;

    /** At startup: "running" jobs nobody touched for 30 s were left by a worker that stopped without warning. */
    Flux<AiJob> recoverInterrupted() {
        return Flux.concat(
                        aiJobRepository.requeueStaleUnapplied(AiJobProgress.APPLYING),
                        aiJobRepository.failStaleApplied(AiJobProgress.APPLYING, INTERRUPTED_MESSAGE))
                .delayUntil(eventPublisher::publishAiJob);
    }

    /** At shutdown: the jobs this worker claimed and did not finish. Jobs that finished meanwhile are left alone. */
    Flux<AiJob> release(Collection<UUID> jobIds) {
        if (jobIds.isEmpty()) {
            return Flux.empty();
        }
        UUID[] ids = jobIds.toArray(UUID[]::new);
        return Flux.concat(
                        aiJobRepository.requeueUnapplied(ids, AiJobProgress.APPLYING),
                        aiJobRepository.failApplied(ids, AiJobProgress.APPLYING, INTERRUPTED_MESSAGE))
                .delayUntil(eventPublisher::publishAiJob);
    }
}
