package com.mirro.api.board;

import com.mirro.api.user.MemberResDto;
import com.mirro.api.user.UserRepository;
import com.mirro.api.workspace.WorkspaceService;
import com.mirro.common.error.MirroException;
import com.mirro.common.realtime.RealtimeClient;
import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class BoardService {

    private static final Logger LOG = LoggerFactory.getLogger(BoardService.class);

    private final BoardRepository boardRepository;
    private final BoardAccessService boardAccessService;
    private final WorkspaceService workspaceService;
    private final UserRepository userRepository;
    private final RealtimeClient realtimeClient;

    public Flux<BoardSummaryResDto> listInWorkspace(UUID workspaceId, UUID userId) {
        return workspaceService.requireRole(workspaceId, userId, Role.VIEWER)
                .thenMany(boardRepository.findInWorkspace(workspaceId, userId));
    }

    public Flux<BoardSummaryResDto> listShared(UUID userId) {
        return boardRepository.findSharedWith(userId);
    }

    @Transactional
    public Mono<BoardResDto> create(UUID workspaceId, UUID userId, BoardRequestDto request) {
        return workspaceService.requireRole(workspaceId, userId, Role.EDITOR)
                .then(createOwnedBy(workspaceId, userId, request.getTitle().trim()))
                .map(board -> toBoardRes(board, Role.OWNER));
    }

    /** Creates a board whose creator becomes its owner, so they can share and rename it. Callers provide the transaction. */
    public Mono<Board> createOwnedBy(UUID workspaceId, UUID creatorId, String title) {
        Instant now = Instant.now();
        return boardRepository.save(new Board(null, workspaceId, title, creatorId, now, now))
                .flatMap(board -> boardRepository.upsertMember(board.getId(), creatorId, Role.OWNER).thenReturn(board));
    }

    public Mono<BoardResDto> get(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .zipWhen(role -> findBoard(boardId))
                .map(roleAndBoard -> toBoardRes(roleAndBoard.getT2(), roleAndBoard.getT1()));
    }

    public Mono<BoardResDto> rename(UUID boardId, UUID userId, BoardRequestDto request) {
        return boardAccessService.requireRole(boardId, userId, Role.OWNER)
                .then(findBoard(boardId))
                .doOnNext(board -> {
                    board.setTitle(request.getTitle().trim());
                    board.setUpdatedAt(Instant.now());
                })
                .flatMap(boardRepository::save)
                .map(board -> toBoardRes(board, Role.OWNER));
    }

    public Flux<MemberResDto> listMembers(UUID boardId, UUID userId) {
        return boardAccessService.requireRole(boardId, userId, Role.VIEWER)
                .thenMany(boardRepository.findMembers(boardId));
    }

    /**
     * Sets the member's board role directly; unlike accepting a share link, this may lower it. Checked after the
     * change, in the same locked transaction: a change that leaves the board without an owner is rolled back (409).
     */
    @Transactional
    public Mono<MemberResDto> setMemberRole(UUID boardId, UUID actorId, UUID memberId, RoleRequestDto request) {
        return boardAccessService.requireRole(boardId, actorId, Role.OWNER)
                .then(boardRepository.lockMembership(boardId))
                .then(userRepository.findById(memberId))
                .switchIfEmpty(Mono.error(MirroException.notFound("User not found")))
                .delayUntil(user -> boardRepository.upsertMember(boardId, user.getId(), request.getRole()))
                .delayUntil(user -> requireAnOwner(boardId))
                .map(user -> new MemberResDto(user.getId(), user.getName(), user.getEmail(), request.getRole()));
    }

    /**
     * Removes the member's own board role. Someone who is also a workspace member keeps the role their workspace
     * membership gives (contract section 3); to shut them out of this board, set a lower role instead.
     */
    @Transactional
    public Mono<Void> removeMember(UUID boardId, UUID actorId, UUID memberId) {
        return boardAccessService.requireRole(boardId, actorId, Role.OWNER)
                .then(boardRepository.lockMembership(boardId))
                .then(boardRepository.deleteMember(boardId, memberId))
                .filter(removedRows -> removedRows > 0)
                .switchIfEmpty(Mono.error(MirroException.notFound("That user has no role of their own on this board")))
                .then(requireAnOwner(boardId));
    }

    /**
     * Deletes the board. Every row that belongs to it goes too (ON DELETE CASCADE), including the realtime
     * engine's {@code board_updates} and {@code board_snapshots}. The engine is told first, so it closes the live
     * document instead of saving more updates for a board that no longer exists; if it cannot be reached the
     * board is deleted anyway, and its connections fail their next role check.
     */
    public Mono<Void> delete(UUID boardId, UUID actorId) {
        return boardAccessService.requireRole(boardId, actorId, Role.OWNER)
                .then(closeLiveDocument(boardId))
                .then(boardRepository.deleteById(boardId));
    }

    private Mono<Board> findBoard(UUID boardId) {
        return boardRepository.findById(boardId)
                .switchIfEmpty(Mono.error(MirroException.notFound("Board not found")));
    }

    private Mono<Void> closeLiveDocument(UUID boardId) {
        return realtimeClient.deleteBoard(boardId)
                .onErrorResume(error -> {
                    LOG.warn("Realtime engine could not close deleted board {}: {}", boardId, error.getMessage());
                    return Mono.empty();
                });
    }

    private Mono<Void> requireAnOwner(UUID boardId) {
        return boardRepository.countOwners(boardId)
                .filter(owners -> owners > 0)
                .switchIfEmpty(Mono.error(MirroException.conflict("A board needs at least one owner")))
                .then();
    }

    private static BoardResDto toBoardRes(Board board, Role role) {
        return new BoardResDto(board.getId(), board.getTitle(), board.getWorkspaceId(), role);
    }
}
