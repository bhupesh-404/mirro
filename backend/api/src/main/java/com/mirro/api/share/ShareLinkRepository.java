package com.mirro.api.share;

import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.r2dbc.repository.Modifying;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface ShareLinkRepository extends ReactiveCrudRepository<ShareLink, String> {

    /** An explicit INSERT: the token is generated in Java, and {@code save()} would treat a set id as an UPDATE. */
    @Modifying
    @Query("""
            INSERT INTO share_links (token, board_id, role, created_by, created_at, revoked)
            VALUES (:token, :boardId, :role, :createdBy, :createdAt, false)
            """)
    Mono<Void> insert(String token, UUID boardId, Role role, UUID createdBy, Instant createdAt);

    Flux<ShareLink> findByBoardIdAndRevokedFalseOrderByCreatedAtDesc(UUID boardId);

    Mono<ShareLink> findByTokenAndRevokedFalse(String token);

    @Query("""
            SELECT l.board_id, b.title AS board_title, l.role
            FROM share_links l
            JOIN boards b ON b.id = l.board_id
            WHERE l.token = :token AND NOT l.revoked
            """)
    Mono<SharePreviewResDto> findPreview(String token);

    @Modifying
    @Query("UPDATE share_links SET revoked = true WHERE board_id = :boardId AND token = :token AND NOT revoked")
    Mono<Integer> revoke(UUID boardId, String token);
}
