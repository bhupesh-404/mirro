package com.mirro.api.share;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;

class ShareLinkApiTest extends ApiTestBase {

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void theOwnerCreatesALinkThatPointsAtThePublicAddress() {
        JsonNode link = json(post(board.getOwnerToken(), Map.of("role", "editor"), "/api/boards/{id}/share-links", board.getBoardId())
                .expectStatus().isOk());

        String token = link.path("token").asString();
        assertThat(link.path("role").asString()).isEqualTo("editor");
        assertThat(link.path("url").asString()).isEqualTo("https://mirro.test/share/" + token);
        get(board.getOwnerToken(), "/api/boards/{id}/share-links", board.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$[0].token").isEqualTo(token)
                .jsonPath("$[0].createdAt").isNotEmpty();
    }

    @Test
    void onlyTheOwnerManagesLinks() {
        expectError(post(board.getEditorToken(), Map.of("role", "viewer"), "/api/boards/{id}/share-links", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
        expectError(get(board.getEditorToken(), "/api/boards/{id}/share-links", board.getBoardId()), HttpStatus.FORBIDDEN, "forbidden");
    }

    @Test
    void aLinkCannotGrantOwnership() {
        expectError(post(board.getOwnerToken(), Map.of("role", "owner"), "/api/boards/{id}/share-links", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
    }

    @Test
    void acceptingALinkGivesANewcomerItsRole() {
        String token = createLink("commenter");
        String newcomer = signup("Newcomer").getToken();

        get(newcomer, "/api/share/{token}", token)
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.boardId").isEqualTo(board.getBoardId().toString())
                .jsonPath("$.boardTitle").isEqualTo("Eval board")
                .jsonPath("$.role").isEqualTo("commenter");
        post(newcomer, Map.of(), "/api/share/{token}/accept", token)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("commenter");
        get(newcomer, "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("commenter");
        get(newcomer, "/api/boards/shared")
                .expectStatus().isOk()
                .expectBody().jsonPath("$[0].id").isEqualTo(board.getBoardId().toString());
    }

    /** A board in the user's own workspace is listed under that workspace, not again under "Shared with me". */
    @Test
    void aBoardInTheUsersOwnWorkspaceIsNotListedAsShared() {
        get(board.getOwnerToken(), "/api/boards/shared")
                .expectStatus().isOk()
                .expectBody().jsonPath("$.length()").isEqualTo(0);
        get(board.getEditorToken(), "/api/boards/shared")
                .expectStatus().isOk()
                .expectBody().jsonPath("$[0].id").isEqualTo(board.getBoardId().toString());
    }

    /** Contract section 3: accepting a link never lowers a role the user already has. */
    @Test
    void acceptingALowerLinkKeepsTheHigherRole() {
        String token = createLink("viewer");

        post(board.getEditorToken(), Map.of(), "/api/share/{token}/accept", token)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
        get(board.getEditorToken(), "/api/boards/{id}", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
    }

    @Test
    void acceptingAHigherLinkRaisesTheRole() {
        String token = createLink("editor");

        post(board.getViewerToken(), Map.of(), "/api/share/{token}/accept", token)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.role").isEqualTo("editor");
    }

    @Test
    void aRevokedLinkNoLongerWorks() {
        String token = createLink("viewer");

        delete(board.getOwnerToken(), "/api/boards/{id}/share-links/{token}", board.getBoardId(), token).expectStatus().isNoContent();

        String newcomer = signup("Late").getToken();
        expectError(get(newcomer, "/api/share/{token}", token), HttpStatus.NOT_FOUND, "not_found");
        expectError(post(newcomer, Map.of(), "/api/share/{token}/accept", token), HttpStatus.NOT_FOUND, "not_found");
        expectError(delete(board.getOwnerToken(), "/api/boards/{id}/share-links/{token}", board.getBoardId(), token),
                HttpStatus.NOT_FOUND, "not_found");
    }

    private String createLink(String role) {
        return json(post(board.getOwnerToken(), Map.of("role", role), "/api/boards/{id}/share-links", board.getBoardId())
                .expectStatus().isOk()).path("token").asString();
    }
}
