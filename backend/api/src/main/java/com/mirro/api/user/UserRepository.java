package com.mirro.api.user;

import java.util.UUID;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Mono;

public interface UserRepository extends ReactiveCrudRepository<UserAccount, UUID> {

    Mono<UserAccount> findByEmail(String email);

    Mono<Boolean> existsByEmail(String email);
}
