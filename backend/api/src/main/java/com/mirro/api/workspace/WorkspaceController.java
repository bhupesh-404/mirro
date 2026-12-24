package com.mirro.api.workspace;

import com.mirro.api.user.MemberResDto;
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

@RestController
@RequestMapping("/api/workspaces")
@RequiredArgsConstructor
public class WorkspaceController {

    private final WorkspaceService workspaceService;

    @GetMapping
    public Flux<WorkspaceResDto> list(@AuthenticationPrincipal AuthUser user) {
        return workspaceService.listForUser(user.id());
    }

    @PostMapping
    public Mono<WorkspaceResDto> create(@Valid @RequestBody WorkspaceRequestDto request,
                                        @AuthenticationPrincipal AuthUser user) {
        return workspaceService.create(user.id(), request);
    }

    @PostMapping("/{workspaceId}/members")
    public Mono<MemberResDto> addMember(@PathVariable UUID workspaceId, @Valid @RequestBody MemberRequestDto request,
                                        @AuthenticationPrincipal AuthUser user) {
        return workspaceService.addMember(workspaceId, user.id(), request);
    }
}
