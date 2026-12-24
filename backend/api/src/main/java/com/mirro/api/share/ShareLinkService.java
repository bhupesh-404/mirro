package com.mirro.api.share;

import com.mirro.api.board.BoardAccessService;
import com.mirro.api.config.ApiProperties;
import com.mirro.common.error.MirroException;
import com.mirro.common.security.Role;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class ShareLinkService {

    private static final int TOKEN_BYTES = 24;

    private final ShareLinkRepository shareLinkRepository;
    private final BoardAccessService boardAccessService;
    private final ApiProperties apiProperties;
    private final SecureRandom secureRandom = new SecureRandom();

    public Mono<ShareLinkResDto> create(UUID boardId, UUID userId, ShareLinkRequestDto request) {
        return boardAccessService.requireRole(boardId, userId, Role.OWNER)
                .thenReturn(request.getRole())
                .filter(role -> !Role.OWNER.equals(role))
                .switchIfEmpty(Mono.error(MirroException.badRequest("A share link can grant editor, commenter or viewer")))
                .map(role -> new ShareLink(newToken(), boardId, role, userId, Instant.now(), false))
                .flatMap(link -> shareLinkRepository.insert(
                                link.getToken(), boardId, link.getRole(), userId, link.getCreatedAt())
                        .thenReturn(link))
                .map(this::toShareLinkRes);
    }

    public Flux<ShareLinkResDto> list(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.OWNER)
                .thenMany(shareLinkRepository.findByBoardIdAndRevokedFalseOrderByCreatedAtDesc(boardId))
                .map(this::toShareLinkRes);
    }

    public Mono<Void> revoke(UUID boardId, UUID userId, String token) {
        return boardAccessService.requireRole(boardId, userId, Role.OWNER)
                .then(shareLinkRepository.revoke(boardId, token))
                .filter(revokedRows -> revokedRows > 0)
                .switchIfEmpty(Mono.error(MirroException.notFound("Share link not found")))
                .then();
    }

    public Mono<SharePreviewResDto> preview(String token) {
        return shareLinkRepository.findPreview(token)
                .switchIfEmpty(Mono.error(MirroException.notFound("Share link not found")));
    }

    /** Joins the board with the link's role, but never lowers a role the user already has. */
    public Mono<ShareAcceptResDto> accept(String token, UUID userId) {
        return shareLinkRepository.findByTokenAndRevokedFalse(token)
                .switchIfEmpty(Mono.error(MirroException.notFound("Share link not found")))
                .flatMap(link -> boardAccessService.grantAtLeast(link.getBoardId(), userId, link.getRole())
                        .map(role -> new ShareAcceptResDto(link.getBoardId(), role)));
    }

    private ShareLinkResDto toShareLinkRes(ShareLink link) {
        String url = StringUtils.stripEnd(apiProperties.publicBaseUrl(), "/") + "/share/" + link.getToken();
        return new ShareLinkResDto(link.getToken(), link.getRole(), url, link.getCreatedAt());
    }

    private String newToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
