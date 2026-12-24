package com.mirro.api.config;

import com.mirro.common.security.AuthUser;
import java.util.List;
import java.util.UUID;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import reactor.core.publisher.Mono;

/** Makes the verified token's claims available to controllers as {@code @AuthenticationPrincipal AuthUser}. */
class AuthUserConverter implements Converter<Jwt, Mono<AbstractAuthenticationToken>> {

    @Override
    public Mono<AbstractAuthenticationToken> convert(Jwt jwt) {
        return Mono.fromCallable(() -> toAuthUser(jwt))
                .onErrorMap(IllegalArgumentException.class,
                        error -> new InvalidBearerTokenException("Token subject is not a user id"))
                .map(user -> new UsernamePasswordAuthenticationToken(user, jwt, List.of()));
    }

    private static AuthUser toAuthUser(Jwt jwt) {
        return new AuthUser(UUID.fromString(jwt.getSubject()), jwt.getClaimAsString("name"), jwt.getClaimAsString("email"));
    }
}
