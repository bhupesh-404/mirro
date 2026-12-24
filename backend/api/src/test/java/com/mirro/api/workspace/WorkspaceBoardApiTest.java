package com.mirro.api.workspace;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.auth.AuthResDto;
import com.mirro.api.eval.EvalSessionResDto;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;

class WorkspaceBoardApiTest extends ApiTestBase {

    @Autowired
    private DatabaseClient db;

    @Test
    void aUserCreatesAWorkspaceAndABoardTheyOwn() {
        String token = signup("Maker").getToken();

        JsonNode workspace = json(post(token, Map.of("name", "Product"), "/api/workspaces").expectStatus().isOk());
        assertThat(workspace.path("role").asString()).isEqualTo("owner");
        String workspaceId = workspace.path("id").asString();

        JsonNode board = json(post(token, Map.of("title", "Roadmap"), "/api/workspaces/{id}/boards", workspaceId).expectStatus().isOk());
        assertThat(board.path("workspaceId").asString()).isEqualTo(workspaceId);
        assertThat(board.path("role").asString()).isEqualTo("owner");

        get(token, "/api/workspaces/{id}/boards", workspaceId)
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$[0].title").isEqualTo("Roadmap")
                .jsonPath("$[0].updatedAt").isNotEmpty();
    }

    @Test
    void anEmptyWorkspaceListsNoBoardsAndStrangersCannotListIt() {
        String token = signup("Owner").getToken();
        String workspaceId = json(post(token, Map.of("name", "Empty"), "/api/workspaces").expectStatus().isOk()).path("id").asString();

        get(token, "/api/workspaces/{id}/boards", workspaceId).expectStatus().isOk().expectBody().jsonPath("$.length()").isEqualTo(0);
        expectError(get(signup("Stranger").getToken(), "/api/workspaces/{id}/boards", workspaceId), HttpStatus.FORBIDDEN, "forbidden");
        expectError(get(token, "/api/workspaces/{id}/boards", UUID.randomUUID()), HttpStatus.NOT_FOUND, "not_found");
    }

    @Test
    void aWorkspaceOwnerAddsMembersByEmail() {
        String owner = signup("Owner").getToken();
        AuthResDto colleague = signup("Colleague");
        String workspaceId = json(post(owner, Map.of("name", "Team"), "/api/workspaces").expectStatus().isOk()).path("id").asString();

        post(owner, Map.of("email", colleague.getUser().getEmail(), "role", "editor"), "/api/workspaces/{id}/members", workspaceId)
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.userId").isEqualTo(colleague.getUser().getId().toString())
                .jsonPath("$.role").isEqualTo("editor");
        expectError(post(owner, Map.of("email", "nobody-" + UUID.randomUUID() + "@x.test", "role", "viewer"),
                "/api/workspaces/{id}/members", workspaceId), HttpStatus.NOT_FOUND, "not_found");
        expectError(post(colleague.getToken(), Map.of("email", colleague.getUser().getEmail(), "role", "owner"),
                "/api/workspaces/{id}/members", workspaceId), HttpStatus.FORBIDDEN, "forbidden");
        post(colleague.getToken(), Map.of("title", "Their board"), "/api/workspaces/{id}/boards", workspaceId)
                .expectStatus().isOk();
    }

    @Test
    void onlyTheBoardOwnerRenamesIt() {
        EvalSessionResDto board = newBoard();

        expectError(patch(board.getEditorToken(), Map.of("title", "Hijacked"), "/api/boards/{id}", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
        patch(board.getOwnerToken(), Map.of("title", "Sprint retro"), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.title").isEqualTo("Sprint retro");
        expectError(patch(board.getOwnerToken(), Map.of("title", ""), "/api/boards/{id}", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
    }

    @Test
    void membersAreListedWithTheirEffectiveRoleAndTheOwnerChangesThem() {
        EvalSessionResDto board = newBoard();
        UUID viewerId = userIdOf(board.getViewerToken());

        get(board.getViewerToken(), "/api/boards/{id}/members", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.length()").isEqualTo(4);
        client.put().uri("/api/boards/{id}/members/{userId}", board.getBoardId(), viewerId)
                .headers(headers -> headers.setBearerAuth(board.getOwnerToken()))
                .bodyValue(Map.of("role", "editor"))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
        get(board.getViewerToken(), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
        expectError(client.put().uri("/api/boards/{id}/members/{userId}", board.getBoardId(), viewerId)
                        .headers(headers -> headers.setBearerAuth(board.getEditorToken()))
                        .bodyValue(Map.of("role", "owner"))
                        .exchange(),
                HttpStatus.FORBIDDEN, "forbidden");
    }

    /** The eval owner is both board owner and workspace owner; a board role overrides the workspace one. */
    @Test
    void theLastOwnerCannotStepDownUntilSomeoneElseIsOwner() {
        EvalSessionResDto board = newBoard();
        UUID ownerId = userIdOf(board.getOwnerToken());
        UUID editorId = userIdOf(board.getEditorToken());

        expectError(setBoardRole(board.getOwnerToken(), board.getBoardId(), ownerId, "editor"), HttpStatus.CONFLICT, "conflict");
        get(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("owner");

        setBoardRole(board.getOwnerToken(), board.getBoardId(), editorId, "owner").expectStatus().isOk();
        setBoardRole(board.getOwnerToken(), board.getBoardId(), ownerId, "editor").expectStatus().isOk();
        get(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
    }

    @Test
    void theLastWorkspaceOwnerCannotStepDown() {
        AuthResDto owner = signup("Owner");
        AuthResDto colleague = signup("Colleague");
        String workspaceId = json(post(owner.getToken(), Map.of("name", "Team"), "/api/workspaces").expectStatus().isOk())
                .path("id").asString();

        expectError(post(owner.getToken(), Map.of("email", owner.getUser().getEmail(), "role", "editor"),
                "/api/workspaces/{id}/members", workspaceId), HttpStatus.CONFLICT, "conflict");
        post(owner.getToken(), Map.of("email", colleague.getUser().getEmail(), "role", "owner"), "/api/workspaces/{id}/members", workspaceId)
                .expectStatus().isOk();
        post(owner.getToken(), Map.of("email", owner.getUser().getEmail(), "role", "editor"), "/api/workspaces/{id}/members", workspaceId)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
    }

    @Test
    void theOwnerRemovesAMemberButNeverTheLastOwner() {
        EvalSessionResDto board = newBoard();
        UUID viewerId = userIdOf(board.getViewerToken());
        UUID ownerId = userIdOf(board.getOwnerToken());

        expectError(delete(board.getEditorToken(), "/api/boards/{id}/members/{userId}", board.getBoardId(), viewerId),
                HttpStatus.FORBIDDEN, "forbidden");
        delete(board.getOwnerToken(), "/api/boards/{id}/members/{userId}", board.getBoardId(), viewerId)
                .expectStatus().isNoContent();
        expectError(get(board.getViewerToken(), "/api/boards/{id}", board.getBoardId()), HttpStatus.FORBIDDEN, "forbidden");
        expectError(delete(board.getOwnerToken(), "/api/boards/{id}/members/{userId}", board.getBoardId(), viewerId),
                HttpStatus.NOT_FOUND, "not_found");
        // The owner's own board role goes, but they still own the eval workspace, so they stay owner: allowed.
        delete(board.getOwnerToken(), "/api/boards/{id}/members/{userId}", board.getBoardId(), ownerId)
                .expectStatus().isNoContent();
        get(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("owner");
    }

    @Test
    void removingTheOnlyOwnersBoardRoleIsRefused() {
        AuthResDto owner = signup("Owner");
        AuthResDto guest = signup("Guest");
        String workspaceId = json(post(owner.getToken(), Map.of("name", "Team"), "/api/workspaces").expectStatus().isOk())
                .path("id").asString();
        String boardId = json(post(owner.getToken(), Map.of("title", "Plan"), "/api/workspaces/{id}/boards", workspaceId)
                .expectStatus().isOk()).path("id").asString();
        setBoardRole(owner.getToken(), UUID.fromString(boardId), guest.getUser().getId(), "owner").expectStatus().isOk();
        // The workspace owner hands the board to the guest, then demotes their own board role below owner.
        setBoardRole(owner.getToken(), UUID.fromString(boardId), owner.getUser().getId(), "viewer").expectStatus().isOk();

        expectError(delete(guest.getToken(), "/api/boards/{id}/members/{userId}", boardId, guest.getUser().getId()),
                HttpStatus.CONFLICT, "conflict");
    }

    /** Deleting a board drops everything that belongs to it, including the realtime engine's stored updates. */
    @Test
    void onlyTheOwnerDeletesABoardAndItsStoredDocumentGoesWithIt() {
        EvalSessionResDto board = newBoard();
        db.sql("INSERT INTO board_updates (board_id, data) VALUES (:boardId, :data)")
                .bind("boardId", board.getBoardId())
                .bind("data", ByteBuffer.wrap(new byte[] {1, 2, 3}))
                .then()
                .block(Duration.ofSeconds(5));
        ENGINE.respondNoContent();

        expectError(delete(board.getEditorToken(), "/api/boards/{id}", board.getBoardId()), HttpStatus.FORBIDDEN, "forbidden");
        delete(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId()).expectStatus().isNoContent();

        RecordedRequest closed = ENGINE.takeRequest();
        assertThat(closed.getMethod()).isEqualTo("DELETE");
        assertThat(closed.getPath()).isEqualTo("/internal/boards/" + board.getBoardId());
        expectError(get(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId()), HttpStatus.NOT_FOUND, "not_found");
        assertThat(db.sql("SELECT count(*) AS left_over FROM board_updates WHERE board_id = :boardId")
                .bind("boardId", board.getBoardId())
                .map(row -> row.get("left_over", Long.class))
                .one()
                .block(Duration.ofSeconds(5))).isZero();
    }

    /** The engine is only told as a courtesy; the board is deleted even when it cannot be reached. */
    @Test
    void aBoardIsDeletedEvenWhenTheEngineFails() {
        EvalSessionResDto board = newBoard();

        delete(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId()).expectStatus().isNoContent();

        expectError(get(board.getOwnerToken(), "/api/boards/{id}", board.getBoardId()), HttpStatus.NOT_FOUND, "not_found");
    }

    private WebTestClient.ResponseSpec setBoardRole(String token, UUID boardId, UUID userId, String role) {
        return client.put().uri("/api/boards/{id}/members/{userId}", boardId, userId)
                .headers(headers -> headers.setBearerAuth(token))
                .bodyValue(Map.of("role", role))
                .exchange();
    }

    @Test
    void anInvalidRoleOrIdIsABadRequest() {
        EvalSessionResDto board = newBoard();

        expectError(client.put().uri("/api/boards/{id}/members/{userId}", board.getBoardId(), UUID.randomUUID())
                        .headers(headers -> headers.setBearerAuth(board.getOwnerToken()))
                        .bodyValue(Map.of("role", "admin"))
                        .exchange(),
                HttpStatus.BAD_REQUEST, "bad_request");
        expectError(get(board.getOwnerToken(), "/api/boards/{id}", "not-a-uuid"), HttpStatus.BAD_REQUEST, "bad_request");
    }
}
