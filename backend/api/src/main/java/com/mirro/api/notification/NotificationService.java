package com.mirro.api.notification;

import static java.util.Objects.isNull;

import com.mirro.common.error.MirroException;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.Comment;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.persistence.NotificationType;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class NotificationService {

    static final int PREVIEW_LENGTH = 140;

    private final NotificationRepository notificationRepository;
    private final CommentRepository commentRepository;
    private final PgEventPublisher eventPublisher;

    public Flux<NotificationResDto> listLatest(UUID userId) {
        return notificationRepository.findLatest(userId);
    }

    public Mono<Void> markRead(UUID userId, UUID notificationId) {
        return notificationRepository.markRead(notificationId, userId)
                .filter(updatedRows -> updatedRows > 0)
                .switchIfEmpty(Mono.error(MirroException.notFound("Notification not found")))
                .then();
    }

    public Mono<Void> markAllRead(UUID userId) {
        return notificationRepository.markAllRead(userId).then();
    }

    /**
     * Notifies mentioned users and, for a reply, everyone else who wrote in the thread. The comment's mentions
     * were already narrowed to users who can view the board. Nobody hears about their own comment, and a user
     * who is both mentioned and in the thread gets one notification, the mention.
     */
    public Mono<Void> notifyAbout(Comment comment) {
        Set<UUID> mentioned = comment.getMentions().stream()
                .filter(userId -> !userId.equals(comment.getAuthorId()))
                .collect(Collectors.toSet());
        Flux<Notification> mentions = Flux.fromIterable(mentioned)
                .map(userId -> newNotification(userId, comment, NotificationType.MENTION));
        Flux<Notification> replies = threadParticipants(comment)
                .filter(userId -> !userId.equals(comment.getAuthorId()) && !mentioned.contains(userId))
                .map(userId -> newNotification(userId, comment, NotificationType.REPLY));
        return Flux.concat(mentions, replies)
                .concatMap(notificationRepository::save)
                .concatMap(saved -> eventPublisher.publishNotification(saved.getUserId(), saved.getBoardId(), saved.getId()))
                .then();
    }

    private Flux<UUID> threadParticipants(Comment comment) {
        if (isNull(comment.getParentId())) {
            return Flux.empty();
        }
        return commentRepository.findThreadAuthorsWithAccess(comment.getBoardId(), comment.getParentId());
    }

    private static Notification newNotification(UUID recipientId, Comment comment, NotificationType type) {
        String preview = StringUtils.abbreviate(comment.getBody(), PREVIEW_LENGTH);
        return new Notification(null, recipientId, comment.getBoardId(), comment.getId(), type,
                comment.getAuthorId(), preview, null, Instant.now());
    }
}
