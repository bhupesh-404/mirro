package com.mirro.api.board;

import com.mirro.common.security.AuthUser;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The boards of one workspace. Lives here so that the workspace package does not depend on boards. */
@RestController
@RequestMapping("/api/workspaces/{workspaceId}/boards")
@RequiredArgsConstructor
public class WorkspaceBoardController {

    private final BoardService boardService;

    @GetMapping
    public Flux<BoardSummaryResDto> list(@PathVariable UUID workspaceId, @AuthenticationPrincipal AuthUser user) {
        return boardService.listInWorkspace(workspaceId, user.id());
    }

    @PostMapping
    public Mono<BoardResDto> create(@PathVariable UUID workspaceId, @Valid @RequestBody BoardRequestDto request,
                                    @AuthenticationPrincipal AuthUser user) {
        return boardService.create(workspaceId, user.id(), request);
    }
}
