package com.mirro.worker.job;

import static java.util.Objects.nonNull;

import com.mirro.common.events.PgEventListener;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import reactor.core.Disposable;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Wakes up on every {@code mirro_ai_jobs} notification, and every 2 s in case one was missed (for example
 * while the LISTEN connection was reconnecting). Each wake-up claims at most one job; at most
 * {@link #MAX_CONCURRENT_JOBS} run at once, and wake-ups that arrive while both slots are busy are dropped:
 * the next poll picks their jobs up.
 * <p>
 * Restarts: at startup, before claiming anything, jobs an earlier worker left "running" are requeued or failed
 * ({@link JobRecovery}); on a graceful shutdown this worker releases its own unfinished jobs the same way. Once
 * a minute, jobs still "running" five minutes after they started (a worker that died and never came back) are
 * marked failed, so nobody's progress bar spins forever.
 */
@Component
@RequiredArgsConstructor
public class JobDispatcher implements SmartLifecycle {

    static final int MAX_CONCURRENT_JOBS = 2;
    static final Duration POLL_INTERVAL = Duration.ofSeconds(2);
    static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);
    static final String ABANDONED_MESSAGE = "The AI worker restarted before this job finished. Please run it again.";
    private static final Logger LOG = LoggerFactory.getLogger(JobDispatcher.class);

    private final PgEventListener jobNotifications;
    private final AiJobRepository aiJobRepository;
    private final AiJobProcessor processor;
    private final JobProgress progress;
    private final JobRecovery recovery;
    /** Jobs this worker claimed and has not finished: the ones a graceful shutdown hands back. */
    private final Set<UUID> inFlight = ConcurrentHashMap.newKeySet();
    private volatile Disposable dispatching;
    private volatile Disposable sweeping;
    private volatile boolean running;

    @Override
    public void start() {
        dispatching = recoverInterruptedJobs()
                .thenMany(Flux.<Object>merge(jobNotifications.payloads(), Flux.interval(Duration.ZERO, POLL_INTERVAL)))
                .onBackpressureDrop()
                .flatMap(wakeUp -> claimAndProcess(), MAX_CONCURRENT_JOBS)
                .subscribe();
        // The startup recovery already covers what the first sweep would find, so the sweep starts a minute later.
        sweeping = Flux.interval(SWEEP_INTERVAL, SWEEP_INTERVAL)
                .onBackpressureDrop()
                .concatMap(tick -> failAbandonedJobs())
                .subscribe();
        running = true;
    }

    /**
     * Stops claiming, cancels the jobs in progress and hands them back ({@link JobRecovery#release}). Spring waits
     * for {@code callback} before it closes the database pool. The set is copied first: cancelling a job removes it.
     */
    @Override
    public void stop(Runnable callback) {
        running = false;
        Set<UUID> unfinished = Set.copyOf(inFlight);
        dispose(sweeping);
        dispose(dispatching);
        recovery.release(unfinished)
                .doOnNext(job -> LOG.info("AI job {} interrupted by shutdown is now {}", job.getId(), job.getStatus().value()))
                .onErrorResume(error -> {
                    LOG.warn("Could not release unfinished AI jobs {}: {}", unfinished, error.toString());
                    return Flux.empty();
                })
                .doFinally(signal -> callback.run())
                .subscribe();
    }

    @Override
    public void stop() {
        stop(() -> {
        });
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    /** Fails every abandoned job (publishing the usual progress event). Errors are logged; the next sweep retries. */
    Flux<AiJob> failAbandonedJobs() {
        return aiJobRepository.findAbandoned()
                .doOnNext(job -> LOG.warn("AI job {} was left running by a stopped worker; marking it failed", job.getId()))
                .concatMap(job -> progress.fail(job, ABANDONED_MESSAGE))
                .onErrorResume(error -> {
                    LOG.warn("Could not sweep abandoned AI jobs: {}", error.toString());
                    return Flux.empty();
                });
    }

    /** Empty when no job is queued. A database error is logged and the loop carries on with the next wake-up. */
    Mono<AiJob> claimAndProcess() {
        return aiJobRepository.claimNext()
                .doOnNext(job -> inFlight.add(job.getId()))
                .flatMap(job -> processor.process(job).doFinally(signal -> inFlight.remove(job.getId())))
                .onErrorResume(error -> {
                    LOG.warn("Could not claim or finish an AI job: {}", error.toString());
                    return Mono.empty();
                });
    }

    private Flux<AiJob> recoverInterruptedJobs() {
        return recovery.recoverInterrupted()
                .doOnNext(job -> LOG.warn("AI job {} was interrupted by an earlier worker; it is now {}",
                        job.getId(), job.getStatus().value()))
                .onErrorResume(error -> {
                    LOG.warn("Could not recover interrupted AI jobs: {}", error.toString());
                    return Flux.empty();
                });
    }

    private static void dispose(Disposable subscription) {
        if (nonNull(subscription)) {
            subscription.dispose();
        }
    }
}
