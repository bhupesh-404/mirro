package com.mirro.api.version;

import com.mirro.common.realtime.dto.VersionIdResDto;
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
@RequestMapping("/api/boards/{boardId}/versions")
@RequiredArgsConstructor
public class VersionController {

    private final VersionService versionService;

    @GetMapping
    public Flux<VersionResDto> list(@PathVariable UUID boardId, @AuthenticationPrincipal AuthUser user) {
        return versionService.list(boardId, user.id());
    }

    @PostMapping
    public Mono<VersionIdResDto> create(@PathVariable UUID boardId, @Valid @RequestBody VersionRequestDto request,
                                        @AuthenticationPrincipal AuthUser user) {
        return versionService.create(boardId, user.id(), request);
    }

    @PostMapping("/{versionId}/restore")
    public Mono<RestoredResDto> restore(@PathVariable UUID boardId, @PathVariable long versionId,
                                        @AuthenticationPrincipal AuthUser user) {
        return versionService.restore(boardId, versionId, user.id());
    }
}
