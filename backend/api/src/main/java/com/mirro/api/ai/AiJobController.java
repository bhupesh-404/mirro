package com.mirro.api.ai;

import com.mirro.common.security.AuthUser;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@RestController
@RequestMapping("/api/boards/{boardId}/ai/jobs")
@RequiredArgsConstructor
public class AiJobController {

    private final AiJobService aiJobService;

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Mono<AiJobCreatedResDto> create(@PathVariable UUID boardId, @Valid @RequestBody AiJobRequestDto request,
                                           @AuthenticationPrincipal AuthUser user) {
        return aiJobService.create(boardId, user.id(), request);
    }

    @GetMapping
    public Flux<AiJobResDto> list(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return aiJobService.list(boardId, user.id());
    }

    @GetMapping("/{jobId}")
    public Mono<AiJobResDto> get(@PathVariable UUID boardId, @PathVariable UUID jobId,
                                 @AuthenticationPrincipal AuthUser user) {
        return aiJobService.get(boardId, jobId, user.id());
    }

    @PostMapping("/{jobId}/undo")
    public Mono<UndoResDto> undo(@PathVariable UUID boardId, @PathVariable UUID jobId,
                                 @AuthenticationPrincipal AuthUser user) {
        return aiJobService.undo(boardId, jobId, user.id());
    }
}
