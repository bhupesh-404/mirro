package com.mirro.api.version;

import java.util.UUID;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.Repository;
import reactor.core.publisher.Flux;

public interface VersionRepository extends Repository<BoardSnapshot, Long> {

    @Query("""
            SELECT s.id, s.label, s.kind, s.object_count, s.created_at, u.name AS created_by_name
            FROM board_snapshots s
            LEFT JOIN users u ON u.id = s.created_by
            WHERE s.board_id = :boardId
            ORDER BY s.id DESC
            """)
    Flux<VersionResDto> findByBoard(UUID boardId);
}
