package com.mirro.api.board;

import com.mirro.common.error.MirroException;
import com.mirro.common.security.Role;
import java.util.Collection;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The single place that answers "what may this user do on this board?" (contract section 3). */
@Service
@RequiredArgsConstructor
public class BoardAccessService {

    private final BoardRepository boardRepository;

    /** The user's effective role; empty when they have no access. Fails with not_found when the board does not exist. */
    public Mono<Role> findRole(UUID boardId, UUID userId) {
        return boardRepository.findAccess(boardId, userId)
                .switchIfEmpty(Mono.error(MirroException.notFound("Board not found")))
                .mapNotNull(BoardAccess::getRole);
    }

    /** For the realtime engine (contract section 8): a missing board and no access are both not_found. */
    public Mono<Role> requireAnyRole(UUID boardId, UUID userId) {
        return findRole(boardId, userId)
                .switchIfEmpty(Mono.error(MirroException.notFound("User has no access to this board")));
    }

    public Mono<Role> requireRole(UUID boardId, UUID userId, Role minimum) {
        return findRole(boardId, userId)
                .filter(role -> role.atLeast(minimum))
                .switchIfEmpty(Mono.error(MirroException.forbidden("Requires " + minimum.value() + " access to this board")));
    }

    /** The subset of {@code userIds} that can view the board. */
    public Flux<UUID> usersWithAccess(UUID boardId, Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Flux.empty();
        }
        return boardRepository.findUsersWithAccess(boardId, userIds.toArray(UUID[]::new));
    }

    /** Raises the user to {@code role} unless they already have it or better; never lowers a role. */
    public Mono<Role> grantAtLeast(UUID boardId, UUID userId, Role role) {
        return findRole(boardId, userId)
                .filter(current -> current.atLeast(role))
                .switchIfEmpty(Mono.defer(() -> boardRepository.upsertMember(boardId, userId, role).thenReturn(role)));
    }
}
