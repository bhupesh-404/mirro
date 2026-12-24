package com.mirro.api.config;

import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.server.resource.web.server.authentication.ServerBearerTokenAuthenticationConverter;
import org.springframework.security.web.server.authentication.ServerAuthenticationConverter;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatcher;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatchers;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

/**
 * Reads the bearer token from the {@code Authorization} header, and also from {@code ?access_token=} on the
 * two SSE endpoints only, because the browser's {@code EventSource} cannot set headers. Elsewhere a token in
 * the URL is ignored, so it never ends up in logs of ordinary requests.
 */
class SseBearerTokenConverter implements ServerAuthenticationConverter {

    private final ServerWebExchangeMatcher sseEndpoints = ServerWebExchangeMatchers.pathMatchers(
            HttpMethod.GET, "/api/boards/*/events", "/api/notifications/stream");
    private final ServerBearerTokenAuthenticationConverter headerOnly = new ServerBearerTokenAuthenticationConverter();
    private final ServerBearerTokenAuthenticationConverter headerOrQuery = new ServerBearerTokenAuthenticationConverter();

    SseBearerTokenConverter() {
        headerOrQuery.setAllowUriQueryParameter(true);
    }

    @Override
    public Mono<Authentication> convert(ServerWebExchange exchange) {
        return sseEndpoints.matches(exchange)
                .flatMap(match -> match.isMatch() ? headerOrQuery.convert(exchange) : headerOnly.convert(exchange));
    }
}
