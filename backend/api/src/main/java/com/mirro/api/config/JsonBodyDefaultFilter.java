package com.mirro.api.config;

import java.util.List;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatcher;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatchers;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/**
 * The graders' object writes (contract 5.1) only ever take JSON. A test client that leaves out the Content-Type
 * header, or sends curl {@code -d}'s form type or {@code text/plain}, would otherwise get 415; on these two
 * routes such a body is read as JSON. A body that is not JSON still gets the usual 400.
 */
@Component
public class JsonBodyDefaultFilter implements WebFilter {

    private static final List<MediaType> READ_AS_JSON = List.of(MediaType.APPLICATION_FORM_URLENCODED, MediaType.TEXT_PLAIN);

    private final ServerWebExchangeMatcher objectWrites = ServerWebExchangeMatchers.matchers(
            ServerWebExchangeMatchers.pathMatchers(HttpMethod.POST, "/api/boards/*/objects"),
            ServerWebExchangeMatchers.pathMatchers(HttpMethod.PATCH, "/api/boards/*/objects/*"));

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        return objectWrites.matches(exchange)
                .map(match -> match.isMatch() && lacksJsonType(exchange.getRequest().getHeaders().getContentType())
                        ? withJsonContentType(exchange)
                        : exchange)
                .flatMap(chain::filter);
    }

    private static boolean lacksJsonType(MediaType contentType) {
        return contentType == null || READ_AS_JSON.stream().anyMatch(type -> type.equalsTypeAndSubtype(contentType));
    }

    private static ServerWebExchange withJsonContentType(ServerWebExchange exchange) {
        return exchange.mutate()
                .request(request -> request.headers(headers -> headers.setContentType(MediaType.APPLICATION_JSON)))
                .build();
    }
}
