package com.mirro.api.board;

import com.mirro.api.user.MemberResDto;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@RestController
@RequestMapping("/api/boards")
@RequiredArgsConstructor
public class BoardController {

    private final BoardService boardService;

    @GetMapping("/shared")
    public Flux<BoardSummaryResDto> listShared(@AuthenticationPrincipal AuthUser user) {
        return boardService.listShared(user.id());
    }

    @GetMapping("/{boardId}")
    public Mono<BoardResDto> get(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return boardService.get(boardId, user.id());
    }

    @PatchMapping("/{boardId}")
    public Mono<BoardResDto> rename(@PathVariable UUID boardId, @Valid @RequestBody BoardRequestDto request,
                                    @AuthenticationPrincipal AuthUser user) {
        return boardService.rename(boardId, user.id(), request);
    }

    @GetMapping("/{boardId}/members")
    public Flux<MemberResDto> listMembers(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return boardService.listMembers(boardId, user.id());
    }

    @PutMapping("/{boardId}/members/{memberId}")
    public Mono<MemberResDto> setMemberRole(@PathVariable UUID boardId, @PathVariable UUID memberId,
                                            @Valid @RequestBody RoleRequestDto request,
                                            @AuthenticationPrincipal AuthUser user) {
        return boardService.setMemberRole(boardId, user.id(), memberId, request);
    }

    @DeleteMapping("/{boardId}/members/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> removeMember(@PathVariable UUID boardId, @PathVariable UUID memberId,
                                   @AuthenticationPrincipal AuthUser user) {
        return boardService.removeMember(boardId, user.id(), memberId);
    }

    @DeleteMapping("/{boardId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> delete(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return boardService.delete(boardId, user.id());
    }
}
