package com.mirro.api.share;

import com.mirro.common.security.AuthUser;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@RestController
@RequiredArgsConstructor
public class ShareLinkController {

    private final ShareLinkService shareLinkService;

    @PostMapping("/api/boards/{boardId}/share-links")
    public Mono<ShareLinkResDto> create(@PathVariable UUID boardId, @Valid @RequestBody ShareLinkRequestDto request,
                                        @AuthenticationPrincipal AuthUser user) {
        return shareLinkService.create(boardId, user.id(), request);
    }

    @GetMapping("/api/boards/{boardId}/share-links")
    public Flux<ShareLinkResDto> list(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return shareLinkService.list(boardId, user.id());
    }

    @DeleteMapping("/api/boards/{boardId}/share-links/{token}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> revoke(@PathVariable UUID boardId, @PathVariable String token,
                             @AuthenticationPrincipal AuthUser user) {
        return shareLinkService.revoke(boardId, user.id(), token);
    }

    @GetMapping("/api/share/{token}")
    public Mono<SharePreviewResDto> preview(@PathVariable String token) {
        return shareLinkService.preview(token);
    }

    @PostMapping("/api/share/{token}/accept")
    public Mono<ShareAcceptResDto> accept(@PathVariable String token, @AuthenticationPrincipal AuthUser user) {
        return shareLinkService.accept(token, user.id());
    }
}
