package com.mirro.api.internal;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import java.net.URI;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.reactive.server.WebTestClient;

/** Contract section 8: the realtime engine's role lookup. */
class InternalRoleApiTest extends ApiTestBase {

    @Value("${local.server.port}")
    private int port;

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void refusesCallsWithoutTheSecret() {
        UUID ownerId = userIdOf(board.getOwnerToken());

        expectError(client.get().uri("/internal/boards/{boardId}/members/{userId}/role", board.getBoardId(), ownerId).exchange(),
                HttpStatus.UNAUTHORIZED, "unauthorized");
        expectError(roleOf(board.getBoardId(), ownerId, "wrong-secret"), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    /** Routing decodes the path, so the secret check must too: {@code %69} is an encoded "i". */
    @Test
    void anEncodedPathDoesNotSkipTheSecretCheck() {
        URI encoded = URI.create("http://localhost:" + port + "/%69nternal/boards/" + board.getBoardId()
                + "/members/" + userIdOf(board.getOwnerToken()) + "/role");

        expectError(client.get().uri(encoded).exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void aUserTokenDoesNotReplaceTheSecret() {
        expectError(client.get().uri("/internal/boards/{boardId}/members/{userId}/role", board.getBoardId(), UUID.randomUUID())
                        .headers(headers -> headers.setBearerAuth(board.getOwnerToken()))
                        .exchange(),
                HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    @Test
    void returnsEachMembersRole() {
        expectRole(board.getOwnerToken(), "owner");
        expectRole(board.getEditorToken(), "editor");
        expectRole(board.getCommenterToken(), "commenter");
        expectRole(board.getViewerToken(), "viewer");
    }

    @Test
    void someoneWithoutAccessAndAnUnknownBoardAreBothNotFound() {
        UUID outsiderId = userIdOf(signup("Outsider").getToken());

        expectError(roleOf(board.getBoardId(), outsiderId, INTERNAL_SECRET), HttpStatus.NOT_FOUND, "not_found");
        expectError(roleOf(UUID.randomUUID(), userIdOf(board.getOwnerToken()), INTERNAL_SECRET), HttpStatus.NOT_FOUND, "not_found");
    }

    private void expectRole(String token, String role) {
        roleOf(board.getBoardId(), userIdOf(token), INTERNAL_SECRET)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo(role);
    }

    private WebTestClient.ResponseSpec roleOf(UUID boardId, UUID userId, String secret) {
        return client.get().uri("/internal/boards/{boardId}/members/{userId}/role", boardId, userId)
                .header("X-Internal-Secret", secret)
                .exchange();
    }
}
