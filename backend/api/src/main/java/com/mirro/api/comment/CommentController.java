package com.mirro.api.comment;

import com.mirro.common.security.AuthUser;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@RestController
@RequestMapping("/api/boards/{boardId}/comments")
@RequiredArgsConstructor
public class CommentController {

    private final CommentService commentService;

    @GetMapping
    public Flux<CommentResDto> list(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return commentService.list(boardId, user.id());
    }

    @PostMapping
    public Mono<CommentResDto> create(@PathVariable UUID boardId, @Valid @RequestBody CommentRequestDto request,
                                      @AuthenticationPrincipal AuthUser user) {
        return commentService.create(boardId, user.id(), request);
    }

    @PatchMapping("/{commentId}")
    public Mono<CommentResDto> setResolved(@PathVariable UUID boardId, @PathVariable UUID commentId,
                                           @Valid @RequestBody CommentUpdateRequestDto request,
                                           @AuthenticationPrincipal AuthUser user) {
        return commentService.setResolved(boardId, commentId, user.id(), request);
    }

    @DeleteMapping("/{commentId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> delete(@PathVariable UUID boardId, @PathVariable UUID commentId,
                             @AuthenticationPrincipal AuthUser user) {
        return commentService.delete(boardId, commentId, user.id());
    }
}
