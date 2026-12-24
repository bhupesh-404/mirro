package com.mirro.api.comment;

import static java.util.Objects.isNull;

import com.mirro.api.board.BoardAccessService;
import com.mirro.api.notification.NotificationService;
import com.mirro.common.error.MirroException;
import com.mirro.common.events.CommentAction;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.Comment;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.util.function.Tuple2;

@Service
@RequiredArgsConstructor
public class CommentService {

    private final CommentRepository commentRepository;
    private final CommentReadRepository commentReadRepository;
    private final BoardAccessService boardAccessService;
    private final NotificationService notificationService;
    private final PgEventPublisher eventPublisher;

    public Flux<CommentResDto> list(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(commentReadRepository.findByBoard(boardId));
    }

    /** Saves the comment, its notifications and their events in one transaction; Postgres sends the events on commit. */
    @Transactional
    public Mono<CommentResDto> create(UUID boardId, UUID authorId, CommentRequestDto request) {
        return boardAccessService.requireRole(boardId, authorId, Role.COMMENTER)
                .thenReturn(newComment(boardId, authorId, request))
                .flatMap(this::attachToThread)
                .flatMap(this::keepViewableMentions)
                .flatMap(commentRepository::save)
                .delayUntil(notificationService::notifyAbout)
                .delayUntil(comment -> announce(comment, CommentAction.CREATED))
                .flatMap(comment -> commentReadRepository.findView(comment.getId()));
    }

    @Transactional
    public Mono<CommentResDto> setResolved(UUID boardId, UUID commentId, UUID userId, CommentUpdateRequestDto request) {
        return boardAccessService.requireRole(boardId, userId, Role.COMMENTER)
                .then(findOnBoard(boardId, commentId))
                .doOnNext(comment -> comment.setResolved(request.getResolved()))
                .flatMap(commentRepository::save)
                .delayUntil(comment -> announce(comment, CommentAction.UPDATED))
                .flatMap(comment -> commentReadRepository.findView(comment.getId()));
    }

    /** Deleting the first comment of a thread deletes its replies too (ON DELETE CASCADE). */
    @Transactional
    public Mono<Void> delete(UUID boardId, UUID commentId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .zipWhen(role -> findOnBoard(boardId, commentId))
                .filter(roleAndComment -> mayDelete(userId, roleAndComment.getT1(), roleAndComment.getT2()))
                .switchIfEmpty(Mono.error(MirroException.forbidden("Only the author or the board owner can delete a comment")))
                .map(Tuple2::getT2)
                .flatMap(comment -> commentRepository.delete(comment).then(announce(comment, CommentAction.DELETED)));
    }

    private Mono<Comment> findOnBoard(UUID boardId, UUID commentId) {
        return commentRepository.findByIdAndBoardId(commentId, boardId)
                .switchIfEmpty(Mono.error(MirroException.notFound("Comment not found")));
    }

    /** Threads are one level deep: a reply to a reply joins the thread of the first comment. */
    private Mono<Comment> attachToThread(Comment comment) {
        if (isNull(comment.getParentId())) {
            return Mono.just(comment);
        }
        return commentRepository.findByIdAndBoardId(comment.getParentId(), comment.getBoardId())
                .switchIfEmpty(Mono.error(MirroException.badRequest("parentId is not a comment on this board")))
                .doOnNext(parent -> comment.setParentId(Objects.requireNonNullElse(parent.getParentId(), parent.getId())))
                .thenReturn(comment);
    }

    /** Contract 5.5: mentions are only kept for users who can view the board. */
    private Mono<Comment> keepViewableMentions(Comment comment) {
        return boardAccessService.usersWithAccess(comment.getBoardId(), comment.getMentions())
                .collectList()
                .doOnNext(comment::setMentions)
                .thenReturn(comment);
    }

    private Mono<Void> announce(Comment comment, CommentAction action) {
        return eventPublisher.publishComment(comment.getBoardId(), comment.getId(), comment.getObjectId(), action);
    }

    private static boolean mayDelete(UUID userId, Role role, Comment comment) {
        return comment.getAuthorId().equals(userId) || Role.OWNER.equals(role);
    }

    private static Comment newComment(UUID boardId, UUID authorId, CommentRequestDto request) {
        List<UUID> mentions = isNull(request.getMentions()) ? List.of() : request.getMentions().stream().distinct().toList();
        return new Comment(null, boardId, request.getObjectId(), request.getParentId(), authorId,
                request.getBody().trim(), mentions, false, Instant.now());
    }
}
