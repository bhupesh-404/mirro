package com.mirro.api.eval;

import com.mirro.api.board.Board;
import com.mirro.api.board.BoardRepository;
import com.mirro.api.board.BoardService;
import com.mirro.api.config.ApiProperties;
import com.mirro.api.user.PasswordHasher;
import com.mirro.api.user.UserAccount;
import com.mirro.api.user.UserRepository;
import com.mirro.api.workspace.WorkspaceService;
import com.mirro.common.error.MirroException;
import com.mirro.common.security.Role;
import com.mirro.common.security.TokenService;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Test hook (contract 5.1): four fresh users, a workspace and a board where each user holds one role.
 * The users get no usable password: graders only need the tokens, and skipping BCrypt keeps this fast.
 */
@Service
@RequiredArgsConstructor
public class EvalSessionService {

    private final ApiProperties apiProperties;
    private final UserRepository userRepository;
    private final WorkspaceService workspaceService;
    private final BoardService boardService;
    private final BoardRepository boardRepository;
    private final TokenService tokenService;

    @Transactional
    public Mono<EvalSessionResDto> createSession() {
        if (!Boolean.TRUE.equals(apiProperties.evalHooksEnabled())) {
            return Mono.error(MirroException.notFound("Not found"));
        }
        String runId = UUID.randomUUID().toString().substring(0, 8);
        return Flux.fromArray(Role.values())
                .concatMap(role -> createUser(role, runId).map(user -> Map.entry(role, user)))
                .collectMap(Map.Entry::getKey, Map.Entry::getValue)
                .flatMap(this::createBoardFor);
    }

    private Mono<UserAccount> createUser(Role role, String runId) {
        String roleName = role.value();
        String email = "eval-" + roleName + "-" + runId + "@eval.mirro.test";
        String name = "Eval " + roleName.substring(0, 1).toUpperCase(Locale.ROOT) + roleName.substring(1);
        return userRepository.save(new UserAccount(null, email, name, PasswordHasher.UNUSABLE_HASH, Instant.now()));
    }

    private Mono<EvalSessionResDto> createBoardFor(Map<Role, UserAccount> usersByRole) {
        UUID ownerId = usersByRole.get(Role.OWNER).getId();
        return workspaceService.createOwnedBy(ownerId, "Eval workspace")
                .flatMap(workspace -> boardService.createOwnedBy(workspace.getId(), ownerId, "Eval board"))
                .flatMap(board -> addMembers(board, usersByRole).thenReturn(toSession(board, usersByRole)));
    }

    private Mono<Void> addMembers(Board board, Map<Role, UserAccount> usersByRole) {
        return Flux.fromIterable(usersByRole.entrySet())
                .concatMap(entry -> boardRepository.upsertMember(board.getId(), entry.getValue().getId(), entry.getKey()))
                .then();
    }

    private EvalSessionResDto toSession(Board board, Map<Role, UserAccount> usersByRole) {
        return new EvalSessionResDto(
                board.getId(),
                tokenFor(usersByRole.get(Role.OWNER)),
                tokenFor(usersByRole.get(Role.EDITOR)),
                tokenFor(usersByRole.get(Role.COMMENTER)),
                tokenFor(usersByRole.get(Role.VIEWER)));
    }

    private String tokenFor(UserAccount user) {
        return tokenService.issue(user.getId(), user.getName(), user.getEmail());
    }
}
