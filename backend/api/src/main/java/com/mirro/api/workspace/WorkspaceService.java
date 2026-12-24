package com.mirro.api.workspace;

import com.mirro.api.user.MemberResDto;
import com.mirro.api.user.UserAccount;
import com.mirro.api.user.UserRepository;
import com.mirro.common.error.MirroException;
import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class WorkspaceService {

    private final WorkspaceRepository workspaceRepository;
    private final UserRepository userRepository;

    public Flux<WorkspaceResDto> listForUser(UUID userId) {
        return workspaceRepository.findAllForUser(userId);
    }

    @Transactional
    public Mono<WorkspaceResDto> create(UUID userId, WorkspaceRequestDto request) {
        return createOwnedBy(userId, request.getName().trim())
                .map(workspace -> new WorkspaceResDto(workspace.getId(), workspace.getName(), Role.OWNER));
    }

    /** Creates a workspace with {@code ownerId} as its owner member. Callers provide the transaction. */
    public Mono<Workspace> createOwnedBy(UUID ownerId, String name) {
        return workspaceRepository.save(new Workspace(null, name, ownerId, Instant.now()))
                .flatMap(workspace -> workspaceRepository.upsertMember(workspace.getId(), ownerId, Role.OWNER)
                        .thenReturn(workspace));
    }

    public Mono<Role> requireRole(UUID workspaceId, UUID userId, Role minimum) {
        return workspaceRepository.findAccess(workspaceId, userId)
                .switchIfEmpty(Mono.error(MirroException.notFound("Workspace not found")))
                .mapNotNull(WorkspaceAccess::getRole)
                .filter(role -> role.atLeast(minimum))
                .switchIfEmpty(Mono.error(MirroException.forbidden("Requires " + minimum.value() + " access to the workspace")));
    }

    /**
     * Adds a member or changes their role. The change is checked after it is made, in the same locked
     * transaction: if it left the workspace without an owner, it is rolled back with a 409.
     */
    @Transactional
    public Mono<MemberResDto> addMember(UUID workspaceId, UUID actorId, MemberRequestDto request) {
        return requireRole(workspaceId, actorId, Role.OWNER)
                .then(workspaceRepository.lockMembership(workspaceId))
                .then(userRepository.findByEmail(request.getEmail().trim().toLowerCase(Locale.ROOT)))
                .switchIfEmpty(Mono.error(MirroException.notFound("No user with that email")))
                .delayUntil(user -> workspaceRepository.upsertMember(workspaceId, user.getId(), request.getRole()))
                .delayUntil(user -> requireAnOwner(workspaceId))
                .map(user -> toMember(user, request.getRole()));
    }

    private Mono<Void> requireAnOwner(UUID workspaceId) {
        return workspaceRepository.countOwners(workspaceId)
                .filter(owners -> owners > 0)
                .switchIfEmpty(Mono.error(MirroException.conflict("A workspace needs at least one owner")))
                .then();
    }

    private static MemberResDto toMember(UserAccount user, Role role) {
        return new MemberResDto(user.getId(), user.getName(), user.getEmail(), role);
    }
}
