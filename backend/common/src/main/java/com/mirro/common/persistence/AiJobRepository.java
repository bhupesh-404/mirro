package com.mirro.common.persistence;

import java.util.UUID;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Jobs and their life cycle in SQL. The recovery statements take {@code applying}, the progress a job reaches
 * just before the worker calls the engine ({@code AiJobProgress.APPLYING}): below it nothing reached the board,
 * so the job can safely run again; from it on the board may have changed, so the job is failed (and stays
 * undoable) instead of running twice.
 */
public interface AiJobRepository extends ReactiveCrudRepository<AiJob, UUID> {

    /** Contract section 6: SKIP LOCKED lets several workers poll at once without ever claiming the same job. */
    @Query("""
            UPDATE ai_jobs SET status = 'running', started_at = now(), updated_at = now()
            WHERE id = (SELECT id FROM ai_jobs WHERE status = 'queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
            RETURNING *
            """)
    Mono<AiJob> claimNext();

    /**
     * Jobs a stopped worker left half-done: still "running" five minutes after they started. A live worker
     * never takes that long (the Claude call times out after 120 s), so these can safely be failed.
     */
    @Query("SELECT * FROM ai_jobs WHERE status = 'running' AND started_at < now() - interval '5 minutes'")
    Flux<AiJob> findAbandoned();

    /** Shutdown: this worker's unfinished jobs that had not reached the engine go back to the queue. */
    @Query("""
            UPDATE ai_jobs SET status = 'queued', progress = 0, stage = 'Queued', started_at = NULL, updated_at = now()
            WHERE id = ANY(:ids) AND status = 'running' AND progress < :applying
            RETURNING *
            """)
    Flux<AiJob> requeueUnapplied(UUID[] ids, int applying);

    /** Shutdown: this worker's unfinished jobs that may have reached the engine are failed. */
    @Query("""
            UPDATE ai_jobs SET status = 'failed', stage = 'Failed', error = :error, finished_at = now(), updated_at = now()
            WHERE id = ANY(:ids) AND status = 'running' AND progress >= :applying
            RETURNING *
            """)
    Flux<AiJob> failApplied(UUID[] ids, int applying, String error);

    /**
     * Startup: "running" jobs nobody saved for 30 s were left by a worker that stopped. A live worker saves its
     * job at every stage; only the Claude call (at most 120 s) is longer, and at startup there is no live worker.
     */
    @Query("""
            UPDATE ai_jobs SET status = 'queued', progress = 0, stage = 'Queued', started_at = NULL, updated_at = now()
            WHERE status = 'running' AND updated_at < now() - interval '30 seconds' AND progress < :applying
            RETURNING *
            """)
    Flux<AiJob> requeueStaleUnapplied(int applying);

    @Query("""
            UPDATE ai_jobs SET status = 'failed', stage = 'Failed', error = :error, finished_at = now(), updated_at = now()
            WHERE status = 'running' AND updated_at < now() - interval '30 seconds' AND progress >= :applying
            RETURNING *
            """)
    Flux<AiJob> failStaleApplied(int applying, String error);

    Mono<AiJob> findByIdAndBoardId(UUID id, UUID boardId);

    @Query("""
            SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute') AS last_minute,
                   count(*) AS last_day
            FROM ai_jobs
            WHERE user_id = :userId AND created_at > now() - interval '1 day'
            """)
    Mono<RecentJobCounts> countRecentByUser(UUID userId);

    /**
     * Takes a transaction-scoped lock on one user's job requests (namespace 1 of the advisory locks), so two
     * requests cannot both count the same recent jobs and both pass the rate limit. Released on commit.
     */
    @Query("SELECT 1 FROM (SELECT pg_advisory_xact_lock(1, hashtext(CAST(:userId AS text)))) AS locked")
    Mono<Integer> lockJobRequestsOf(UUID userId);
}
