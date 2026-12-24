package com.mirro.common.persistence;

import java.util.UUID;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface CommentRepository extends ReactiveCrudRepository<Comment, UUID> {

    Mono<Comment> findByIdAndBoardId(UUID id, UUID boardId);

    /** Everyone who wrote in the thread and can still view the board (role resolved as in contract section 3). */
    @Query("""
            SELECT DISTINCT c.author_id
            FROM comments c
            JOIN boards b ON b.id = c.board_id
            LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = c.author_id
            LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = c.author_id
            WHERE c.board_id = :boardId
              AND (c.id = :threadId OR c.parent_id = :threadId)
              AND COALESCE(bm.role, wm.role) IS NOT NULL
            """)
    Flux<UUID> findThreadAuthorsWithAccess(UUID boardId, UUID threadId);

    @Query("""
            DELETE FROM comments
            WHERE board_id = :boardId AND author_id = :authorId AND id = ANY(:ids)
            RETURNING *
            """)
    Flux<Comment> deleteByAuthor(UUID boardId, UUID authorId, UUID[] ids);
}
