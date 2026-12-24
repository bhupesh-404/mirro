package com.mirro.api.board;

import com.mirro.api.user.MemberResDto;
import com.mirro.common.security.Role;
import java.util.UUID;
import org.springframework.data.r2dbc.repository.Modifying;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Contract section 3 in SQL: the role on a board is the board_members role if present, otherwise the
 * workspace_members role, otherwise none. Every query below resolves it with the same COALESCE.
 */
public interface BoardRepository extends ReactiveCrudRepository<Board, UUID> {

    /** Empty when the board does not exist; a row with a null role when the user has no access. */
    @Query("""
            SELECT b.id AS board_id, COALESCE(bm.role, wm.role) AS role
            FROM boards b
            LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = :userId
            LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = :userId
            WHERE b.id = :boardId
            """)
    Mono<BoardAccess> findAccess(UUID boardId, UUID userId);

    @Query("""
            SELECT b.id, b.title, COALESCE(bm.role, wm.role) AS role, b.updated_at
            FROM boards b
            JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = :userId
            LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = :userId
            WHERE b.workspace_id = :workspaceId
            ORDER BY b.updated_at DESC
            """)
    Flux<BoardSummaryResDto> findInWorkspace(UUID workspaceId, UUID userId);

    /** Boards reached only through board membership: boards in the user's own workspaces are listed there instead. */
    @Query("""
            SELECT b.id, b.title, bm.role, b.updated_at
            FROM board_members bm
            JOIN boards b ON b.id = bm.board_id
            WHERE bm.user_id = :userId
              AND NOT EXISTS (SELECT 1 FROM workspace_members wm
                              WHERE wm.workspace_id = b.workspace_id AND wm.user_id = :userId)
            ORDER BY b.updated_at DESC
            """)
    Flux<BoardSummaryResDto> findSharedWith(UUID userId);

    /** Board members plus members of the board's workspace, each with their effective role. */
    @Query("""
            SELECT u.id AS user_id, u.name, u.email, COALESCE(bm.role, wm.role) AS role
            FROM boards b
            JOIN users u ON u.id IN (
                SELECT user_id FROM board_members WHERE board_id = b.id
                UNION
                SELECT user_id FROM workspace_members WHERE workspace_id = b.workspace_id)
            LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = u.id
            LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = u.id
            WHERE b.id = :boardId
            ORDER BY u.name
            """)
    Flux<MemberResDto> findMembers(UUID boardId);

    /** The subset of {@code userIds} that can view the board. */
    @Query("""
            SELECT u.id
            FROM users u
            JOIN boards b ON b.id = :boardId
            LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = u.id
            LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = u.id
            WHERE u.id = ANY(:userIds) AND COALESCE(bm.role, wm.role) IS NOT NULL
            """)
    Flux<UUID> findUsersWithAccess(UUID boardId, UUID[] userIds);

    @Modifying
    @Query("""
            INSERT INTO board_members (board_id, user_id, role) VALUES (:boardId, :userId, :role)
            ON CONFLICT (board_id, user_id) DO UPDATE SET role = EXCLUDED.role
            """)
    Mono<Void> upsertMember(UUID boardId, UUID userId, Role role);

    @Modifying
    @Query("DELETE FROM board_members WHERE board_id = :boardId AND user_id = :userId")
    Mono<Integer> deleteMember(UUID boardId, UUID userId);

    /**
     * Locks the board row until the transaction ends, so two owners changing roles at the same moment take turns
     * and cannot both see "someone else is still owner" and leave the board with none.
     */
    @Query("SELECT id FROM boards WHERE id = :boardId FOR UPDATE")
    Mono<UUID> lockMembership(UUID boardId);

    /** Users whose effective role (board role, else workspace role) is owner. */
    @Query("""
            SELECT count(*) FROM (
                SELECT bm.user_id FROM board_members bm WHERE bm.board_id = :boardId AND bm.role = 'owner'
                UNION
                SELECT wm.user_id
                FROM boards b
                JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.role = 'owner'
                WHERE b.id = :boardId
                  AND NOT EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = wm.user_id)
            ) AS owners
            """)
    Mono<Long> countOwners(UUID boardId);
}
