package com.mirro.api.ai;

import com.mirro.common.persistence.AiJob;
import java.util.UUID;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Job reads joined with the requester's name, shaped as the API returns them. Writes use {@code AiJobRepository}. */
public interface AiJobReadRepository extends Repository<AiJob, UUID> {

    @Query("""
            SELECT j.id, j.type, j.status, j.progress, j.stage, j.result, j.error, u.name AS user_name, j.created_at
            FROM ai_jobs j
            JOIN users u ON u.id = j.user_id
            WHERE j.board_id = :boardId
            ORDER BY j.created_at DESC
            LIMIT 20
            """)
    Flux<AiJobResDto> findLatestByBoard(UUID boardId);

    @Query("""
            SELECT j.id, j.type, j.status, j.progress, j.stage, j.result, j.error, u.name AS user_name, j.created_at
            FROM ai_jobs j
            JOIN users u ON u.id = j.user_id
            WHERE j.id = :jobId AND j.board_id = :boardId
            """)
    Mono<AiJobResDto> findView(UUID jobId, UUID boardId);
}
