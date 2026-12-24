package com.mirro.api.workspace;

import com.mirro.common.security.Role;
import java.util.UUID;
import org.springframework.data.r2dbc.repository.Modifying;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface WorkspaceRepository extends ReactiveCrudRepository<Workspace, UUID> {

    @Query("""
            SELECT w.id, w.name, wm.role
            FROM workspaces w
            JOIN workspace_members wm ON wm.workspace_id = w.id
            WHERE wm.user_id = :userId
            ORDER BY w.created_at
            """)
    Flux<WorkspaceResDto> findAllForUser(UUID userId);

    /** Empty when the workspace does not exist; a row with a null role when the user is not a member. */
    @Query("""
            SELECT w.id AS workspace_id, wm.role
            FROM workspaces w
            LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = :userId
            WHERE w.id = :workspaceId
            """)
    Mono<WorkspaceAccess> findAccess(UUID workspaceId, UUID userId);

    @Modifying
    @Query("""
            INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (:workspaceId, :userId, :role)
            ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
            """)
    Mono<Void> upsertMember(UUID workspaceId, UUID userId, Role role);

    /** Locks the workspace row until the transaction ends, so concurrent role changes take turns. */
    @Query("SELECT id FROM workspaces WHERE id = :workspaceId FOR UPDATE")
    Mono<UUID> lockMembership(UUID workspaceId);

    @Query("SELECT count(*) FROM workspace_members WHERE workspace_id = :workspaceId AND role = 'owner'")
    Mono<Long> countOwners(UUID workspaceId);
}
