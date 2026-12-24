package com.mirro.api.notification;

import java.util.UUID;
import org.springframework.data.r2dbc.repository.Modifying;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface NotificationRepository extends ReactiveCrudRepository<Notification, UUID> {

    @Query("""
            SELECT n.id, n.type, n.board_id, b.title AS board_title, n.comment_id, u.name AS actor_name,
                   n.preview, n.read_at IS NOT NULL AS read, n.created_at
            FROM notifications n
            JOIN boards b ON b.id = n.board_id
            LEFT JOIN users u ON u.id = n.actor_id
            WHERE n.user_id = :userId
            ORDER BY n.created_at DESC
            LIMIT 50
            """)
    Flux<NotificationResDto> findLatest(UUID userId);

    @Modifying
    @Query("UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = :id AND user_id = :userId")
    Mono<Integer> markRead(UUID id, UUID userId);

    @Modifying
    @Query("UPDATE notifications SET read_at = now() WHERE user_id = :userId AND read_at IS NULL")
    Mono<Integer> markAllRead(UUID userId);
}
