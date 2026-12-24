package com.mirro.api.config;

import com.mirro.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatcher;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatchers;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/**
 * Guards {@code /internal/**}: only callers that know {@code INTERNAL_SECRET} get through. The path is matched
 * the way requests are routed (decoded, as a path pattern), not as raw text: otherwise {@code /%69nternal/...}
 * would skip this check and still reach the internal controller.
 */
public class InternalSecretFilter implements WebFilter {

    static final String SECRET_HEADER = "X-Internal-Secret";

    private final ServerWebExchangeMatcher internalPaths = ServerWebExchangeMatchers.pathMatchers("/internal/**");
    private final byte[] expectedSecret;
    private final JsonErrorWriter errorWriter;

    public InternalSecretFilter(String secret, JsonErrorWriter errorWriter) {
        this.expectedSecret = secret.getBytes(StandardCharsets.UTF_8);
        this.errorWriter = errorWriter;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        return internalPaths.matches(exchange)
                .flatMap(match -> match.isMatch() && !hasValidSecret(exchange.getRequest().getHeaders().getFirst(SECRET_HEADER))
                        ? errorWriter.write(exchange, ErrorCode.UNAUTHORIZED, "Missing or wrong " + SECRET_HEADER)
                        : chain.filter(exchange));
    }

    /** Constant-time comparison, so response timing does not leak how much of the secret matched. */
    private boolean hasValidSecret(String presented) {
        return presented != null
                && MessageDigest.isEqual(expectedSecret, presented.getBytes(StandardCharsets.UTF_8));
    }
}
