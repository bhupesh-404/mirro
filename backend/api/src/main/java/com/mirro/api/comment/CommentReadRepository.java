package com.mirro.api.comment;

import com.mirro.common.persistence.Comment;
import java.util.UUID;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Comment reads joined with the author's name, shaped as the API returns them. Writes use {@code CommentRepository}. */
public interface CommentReadRepository extends Repository<Comment, UUID> {

    @Query("""
            SELECT c.id, c.object_id, c.parent_id, c.author_id, u.name AS author_name, c.body, c.mentions,
                   c.resolved, c.created_at
            FROM comments c
            JOIN users u ON u.id = c.author_id
            WHERE c.board_id = :boardId
            ORDER BY c.created_at, c.id
            """)
    Flux<CommentResDto> findByBoard(UUID boardId);

    @Query("""
            SELECT c.id, c.object_id, c.parent_id, c.author_id, u.name AS author_name, c.body, c.mentions,
                   c.resolved, c.created_at
            FROM comments c
            JOIN users u ON u.id = c.author_id
            WHERE c.id = :commentId
            """)
    Mono<CommentResDto> findView(UUID commentId);
}
