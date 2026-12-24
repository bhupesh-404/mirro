package com.mirro.api.auth;

import com.mirro.api.user.PasswordHasher;
import com.mirro.api.user.UserAccount;
import com.mirro.api.user.UserRepository;
import com.mirro.api.workspace.WorkspaceService;
import com.mirro.common.error.MirroException;
import com.mirro.common.security.TokenService;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class AuthService {

    static final String PERSONAL_WORKSPACE_NAME = "My workspace";

    private final UserRepository userRepository;
    private final PasswordHasher passwordHasher;
    private final TokenService tokenService;
    private final WorkspaceService workspaceService;
    private final TransactionalOperator transactionalOperator;

    /**
     * Hashes the password first, then creates the user and their personal workspace in one transaction. Hashing
     * takes about 100 ms of CPU; doing it before the transaction means no pooled connection waits on it.
     */
    public Mono<AuthResDto> signup(SignupRequestDto request) {
        String email = normalizeEmail(request.getEmail());
        return passwordHasher.hash(request.getPassword())
                .flatMap(hash -> createAccount(new UserAccount(null, email, request.getName().trim(), hash, Instant.now())))
                .map(this::toAuthRes)
                // Two signups racing for the same email: the unique index decides.
                .onErrorMap(DuplicateKeyException.class, error -> emailTaken());
    }

    private Mono<UserAccount> createAccount(UserAccount account) {
        return userRepository.existsByEmail(account.getEmail())
                .filter(Boolean.FALSE::equals)
                .switchIfEmpty(Mono.error(emailTaken()))
                .then(Mono.defer(() -> userRepository.save(account)))
                .delayUntil(user -> workspaceService.createOwnedBy(user.getId(), PERSONAL_WORKSPACE_NAME))
                .as(transactionalOperator::transactional);
    }

    public Mono<AuthResDto> login(LoginRequestDto request) {
        return userRepository.findByEmail(normalizeEmail(request.getEmail()))
                .filterWhen(user -> passwordHasher.matches(request.getPassword(), user.getPasswordHash()))
                .switchIfEmpty(Mono.error(MirroException.unauthorized("Wrong email or password")))
                .map(this::toAuthRes);
    }

    public Mono<UserResDto> me(UUID userId) {
        return userRepository.findById(userId)
                .switchIfEmpty(Mono.error(MirroException.notFound("User not found")))
                .map(AuthService::toUserRes);
    }

    private AuthResDto toAuthRes(UserAccount user) {
        return new AuthResDto(tokenService.issue(user.getId(), user.getName(), user.getEmail()), toUserRes(user));
    }

    private static UserResDto toUserRes(UserAccount user) {
        return new UserResDto(user.getId(), user.getEmail(), user.getName());
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static MirroException emailTaken() {
        return MirroException.conflict("Email is already registered");
    }
}
