package com.mirro.api.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;

class AuthApiTest extends ApiTestBase {

    @Test
    void signupReturnsATokenAndTheUserAndCreatesTheirPersonalWorkspace() {
        String email = "Ada." + UUID.randomUUID() + "@Example.com";

        JsonNode auth = json(client.post().uri("/api/auth/signup")
                .bodyValue(Map.of("email", email, "name", "Ada", "password", "password123"))
                .exchange()
                .expectStatus().isOk());

        assertThat(auth.path("token").asString()).isNotBlank();
        assertThat(auth.path("user").path("email").asString()).isEqualTo(email.toLowerCase());
        assertThat(auth.path("user").path("name").asString()).isEqualTo("Ada");
        get(auth.path("token").asString(), "/api/workspaces")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$[0].name").isEqualTo("My workspace")
                .jsonPath("$[0].role").isEqualTo("owner");
    }

    @Test
    void anEmailCanOnlyRegisterOnceIgnoringCase() {
        String email = UUID.randomUUID() + "@example.com";
        client.post().uri("/api/auth/signup").bodyValue(Map.of("email", email, "name", "A", "password", "password123"))
                .exchange().expectStatus().isOk();

        expectError(client.post().uri("/api/auth/signup")
                        .bodyValue(Map.of("email", email.toUpperCase(), "name", "B", "password", "password123"))
                        .exchange(),
                HttpStatus.CONFLICT, "conflict");
    }

    @Test
    void signupRejectsAShortPasswordAndABadEmail() {
        expectError(client.post().uri("/api/auth/signup")
                        .bodyValue(Map.of("email", UUID.randomUUID() + "@example.com", "name", "A", "password", "short"))
                        .exchange(),
                HttpStatus.BAD_REQUEST, "bad_request");
        expectError(client.post().uri("/api/auth/signup")
                        .bodyValue(Map.of("email", "not-an-email", "name", "A", "password", "password123"))
                        .exchange(),
                HttpStatus.BAD_REQUEST, "bad_request");
    }

    /** BCrypt reads at most 72 bytes; 25 Devanagari letters are 75 bytes in UTF-8. A clear 400, never a 500. */
    @Test
    void aPasswordLongerThan72BytesIsABadRequest() {
        String devanagari = "क".repeat(25);
        for (String password : new String[] {"p".repeat(73), devanagari}) {
            client.post().uri("/api/auth/signup")
                    .bodyValue(Map.of("email", UUID.randomUUID() + "@example.com", "name", "Long", "password", password))
                    .exchange()
                    .expectStatus().isBadRequest()
                    .expectBody()
                    .jsonPath("$.error").isEqualTo("bad_request")
                    .jsonPath("$.message").value(message -> assertThat((String) message).startsWith("password:"));
        }
        expectError(client.post().uri("/api/auth/login").bodyValue(Map.of("email", "anyone@example.com", "password", "p".repeat(73)))
                .exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
        client.post().uri("/api/auth/signup")
                .bodyValue(Map.of("email", UUID.randomUUID() + "@example.com", "name", "Max", "password", "p".repeat(72)))
                .exchange()
                .expectStatus().isOk();
    }

    @Test
    void loginAcceptsTheRightPasswordOnly() {
        String email = UUID.randomUUID() + "@example.com";
        client.post().uri("/api/auth/signup").bodyValue(Map.of("email", email, "name", "Lin", "password", "password123"))
                .exchange().expectStatus().isOk();

        JsonNode auth = json(client.post().uri("/api/auth/login")
                .bodyValue(Map.of("email", email, "password", "password123"))
                .exchange()
                .expectStatus().isOk());
        assertThat(auth.path("user").path("name").asString()).isEqualTo("Lin");

        expectError(client.post().uri("/api/auth/login").bodyValue(Map.of("email", email, "password", "wrong-password"))
                .exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
        expectError(client.post().uri("/api/auth/login").bodyValue(Map.of("email", "nobody-" + email, "password", "password123"))
                .exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void theAiSystemUserCannotSignIn() {
        expectError(client.post().uri("/api/auth/login").bodyValue(Map.of("email", "ai@mirro.invalid", "password", "!"))
                .exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void meReturnsTheSignedInUser() {
        AuthResDto auth = signup("Grace");

        get(auth.getToken(), "/api/auth/me")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.id").isEqualTo(auth.getUser().getId().toString())
                .jsonPath("$.name").isEqualTo("Grace");
    }

    @Test
    void meRejectsAMissingOrForgedToken() {
        expectError(client.get().uri("/api/auth/me").exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
        expectError(get("not.a.jwt", "/api/auth/me"), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void aTokenInTheQueryStringIsIgnoredOutsideTheEventStreams() {
        AuthResDto auth = signup("Query");

        expectError(client.get().uri("/api/auth/me?access_token={token}", auth.getToken()).exchange(),
                HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void healthAndConfigArePublic() {
        client.get().uri("/api/health").exchange().expectStatus().isOk().expectBody().jsonPath("$.status").isEqualTo("ok");
        client.get().uri("/api/config").exchange().expectStatus().isOk()
                .expectBody().jsonPath("$.evalHooks").isEqualTo(true).jsonPath("$.aiProvider").isEqualTo("stub");
    }
}
