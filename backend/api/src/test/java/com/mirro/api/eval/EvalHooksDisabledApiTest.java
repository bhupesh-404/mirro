package com.mirro.api.eval;

import com.mirro.api.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = "mirro.api.eval-hooks-enabled=false")
class EvalHooksDisabledApiTest extends ApiTestBase {

    @Test
    void theSessionHookIsNotFoundWhenDisabled() {
        expectError(client.post().uri("/api/eval/session").exchange(), HttpStatus.NOT_FOUND, "not_found");
    }

    @Test
    void configTellsTheWebAppThatHooksAreOff() {
        client.get().uri("/api/config")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.evalHooks").isEqualTo(false)
                .jsonPath("$.aiProvider").isEqualTo("stub");
    }
}
