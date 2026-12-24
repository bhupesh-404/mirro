package com.mirro.api.version;

import com.mirro.api.board.BoardAccessService;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.realtime.RealtimeClient;
import com.mirro.common.realtime.dto.VersionIdResDto;
import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Listing reads snapshot rows directly; saving and restoring need the live document, so they go through the engine. */
@Service
@RequiredArgsConstructor
public class VersionService {

    static final String DEFAULT_LABEL = "Saved version";

    private final VersionRepository versionRepository;
    private final BoardAccessService boardAccessService;
    private final RealtimeClient realtimeClient;
    private final PgEventPublisher eventPublisher;

    public Flux<VersionResDto> list(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(versionRepository.findByBoard(boardId));
    }

    public Mono<VersionIdResDto> create(UUID boardId, UUID userId, VersionRequestDto request) {
        String label = StringUtils.defaultIfBlank(request.getLabel(), DEFAULT_LABEL).trim();
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .then(realtimeClient.createVersion(boardId, userId, label))
                .flatMap(versionId -> eventPublisher.publishVersion(boardId).thenReturn(new VersionIdResDto(versionId)));
    }

    public Mono<RestoredResDto> restore(UUID boardId, long versionId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.EDITOR)
                .then(realtimeClient.restoreVersion(boardId, versionId, userId))
                .then(eventPublisher.publishVersion(boardId))
                .thenReturn(new RestoredResDto(true));
    }
}
