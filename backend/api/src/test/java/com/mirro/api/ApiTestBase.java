package com.mirro.api;

import com.mirro.api.auth.AuthResDto;
import com.mirro.api.eval.EvalSessionResDto;
import com.mirro.common.TestDatabase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Full-stack tests: the real API on a random port, a real (embedded) PostgreSQL migrated by Flyway, and a
 * fake realtime engine. Every test seeds its own users and boards, usually through the eval session hook.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "mirro.jwt.secret=test-only-jwt-secret-0123456789abcdef",
        "mirro.internal.secret=" + ApiTestBase.INTERNAL_SECRET,
        "mirro.api.eval-hooks-enabled=true",
        "mirro.api.public-base-url=https://mirro.test/",
        "mirro.ai.rate-per-minute=3",
        "mirro.ai.rate-per-day=50"})
@AutoConfigureWebTestClient
public abstract class ApiTestBase {

    protected static final String INTERNAL_SECRET = "test-only-internal-secret-0123456789";
    protected static final FakeRealtimeEngine ENGINE = new FakeRealtimeEngine();

    @Autowired
    protected WebTestClient client;
    @Autowired
    protected JsonMapper jsonMapper;

    @DynamicPropertySource
    static void environment(DynamicPropertyRegistry registry) {
        registry.add("mirro.database.port", TestDatabase::port);
        registry.add("mirro.internal.realtime-url", ENGINE::url);
    }

    @BeforeEach
    void resetEngine() {
        ENGINE.reset();
    }

    /** A fresh board with an owner, editor, commenter and viewer. */
    protected EvalSessionResDto newBoard() {
        return client.post().uri("/api/eval/session")
                .exchange()
                .expectStatus().isOk()
                .expectBody(EvalSessionResDto.class)
                .returnResult()
                .getResponseBody();
    }

    protected AuthResDto signup(String name) {
        Map<String, String> body = Map.of("email", UUID.randomUUID() + "@test.mirro", "name", name, "password", "password123");
        return client.post().uri("/api/auth/signup")
                .bodyValue(body)
                .exchange()
                .expectStatus().isOk()
                .expectBody(AuthResDto.class)
                .returnResult()
                .getResponseBody();
    }

    protected UUID userIdOf(String token) {
        return UUID.fromString(json(get(token, "/api/auth/me").expectStatus().isOk()).path("id").asString());
    }

    protected WebTestClient.ResponseSpec get(String token, String uri, Object... uriVariables) {
        return client.get().uri(uri, uriVariables).headers(headers -> headers.setBearerAuth(token)).exchange();
    }

    protected WebTestClient.ResponseSpec post(String token, Object body, String uri, Object... uriVariables) {
        return client.post().uri(uri, uriVariables).headers(headers -> headers.setBearerAuth(token)).bodyValue(body).exchange();
    }

    protected WebTestClient.ResponseSpec patch(String token, Object body, String uri, Object... uriVariables) {
        return client.patch().uri(uri, uriVariables).headers(headers -> headers.setBearerAuth(token)).bodyValue(body).exchange();
    }

    protected WebTestClient.ResponseSpec delete(String token, String uri, Object... uriVariables) {
        return client.delete().uri(uri, uriVariables).headers(headers -> headers.setBearerAuth(token)).exchange();
    }

    protected JsonNode json(WebTestClient.ResponseSpec response) {
        return jsonMapper.readTree(response.expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .expectBody(String.class).returnResult().getResponseBody());
    }

    /** Status, JSON content type and the contract's error body. */
    protected static void expectError(WebTestClient.ResponseSpec response, HttpStatus status, String error) {
        response.expectStatus().isEqualTo(status)
                .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .expectBody()
                .jsonPath("$.error").isEqualTo(error)
                .jsonPath("$.message").isNotEmpty();
    }
}
