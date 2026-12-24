package com.mirro.api.config;

import com.mirro.api.error.ErrorResDto;
import com.mirro.common.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

/** Writes the contract's error body from security filters, which run before any controller advice. */
@Component
@RequiredArgsConstructor
public class JsonErrorWriter {

    private final JsonMapper jsonMapper;

    public Mono<Void> write(ServerWebExchange exchange, ErrorCode code, String message) {
        ServerHttpResponse response = exchange.getResponse();
        response.setStatusCode(HttpStatus.valueOf(code.status()));
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        byte[] body = jsonMapper.writeValueAsBytes(new ErrorResDto(code.code(), message));
        return response.writeWith(Mono.just(response.bufferFactory().wrap(body)));
    }
}
