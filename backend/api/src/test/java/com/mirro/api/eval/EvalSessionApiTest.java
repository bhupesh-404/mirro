package com.mirro.api.eval;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;

class EvalSessionApiTest extends ApiTestBase {

    /** The graders parse these exact keys; a camelCase key or an extra field would break their tests. */
    @Test
    void returnsExactlyTheFiveSnakeCaseKeys() {
        Map<String, Object> session = client.post().uri("/api/eval/session")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .expectBody(new ParameterizedTypeReference<Map<String, Object>>() {
                })
                .returnResult()
                .getResponseBody();

        assertThat(session).containsOnlyKeys("board_id", "owner_token", "editor_token", "commenter_token", "viewer_token");
        assertThat(session.values()).allSatisfy(value -> assertThat(value).asString().isNotBlank());
    }

    @Test
    void eachTokenCarriesItsRoleOnTheBoard() {
        EvalSessionResDto session = newBoard();

        assertRole(session, session.getOwnerToken(), "owner");
        assertRole(session, session.getEditorToken(), "editor");
        assertRole(session, session.getCommenterToken(), "commenter");
        assertRole(session, session.getViewerToken(), "viewer");
    }

    @Test
    void everyCallCreatesANewBoard() {
        assertThat(newBoard().getBoardId()).isNotEqualTo(newBoard().getBoardId());
    }

    private void assertRole(EvalSessionResDto session, String token, String role) {
        get(token, "/api/boards/{id}", session.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.id").isEqualTo(session.getBoardId().toString())
                .jsonPath("$.role").isEqualTo(role);
    }
}
