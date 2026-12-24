package com.mirro.api.user;

import com.mirro.common.error.MirroException;
import java.nio.charset.StandardCharsets;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/** BCrypt is deliberately slow CPU work, so it runs on the bounded elastic pool instead of an event-loop thread. */
@Component
public class PasswordHasher {

    /** Stored for accounts nobody may sign in to; it is not a BCrypt hash, so no password matches it. */
    public static final String UNUSABLE_HASH = "!";
    /**
     * BCrypt only reads 72 bytes, and Spring Security refuses longer passwords outright. Bytes, not characters:
     * 25 Devanagari letters are already 75 bytes in UTF-8.
     */
    static final int MAX_PASSWORD_BYTES = 72;

    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    /** Fails with bad_request for a password BCrypt cannot hash, instead of a 500. */
    public Mono<String> hash(String rawPassword) {
        if (isTooLong(rawPassword)) {
            return Mono.error(MirroException.badRequest("password: must be at most " + MAX_PASSWORD_BYTES
                    + " bytes (a long passphrase or non-Latin letters can pass that before 72 characters)"));
        }
        return Mono.fromCallable(() -> encoder.encode(rawPassword)).subscribeOn(Schedulers.boundedElastic());
    }

    /** A password that could never have been stored simply does not match. */
    public Mono<Boolean> matches(String rawPassword, String passwordHash) {
        if (UNUSABLE_HASH.equals(passwordHash) || isTooLong(rawPassword)) {
            return Mono.just(false);
        }
        return Mono.fromCallable(() -> encoder.matches(rawPassword, passwordHash)).subscribeOn(Schedulers.boundedElastic());
    }

    private static boolean isTooLong(String rawPassword) {
        return rawPassword.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES;
    }
}
