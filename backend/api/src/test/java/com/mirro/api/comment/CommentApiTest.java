package com.mirro.api.comment;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;

class CommentApiTest extends ApiTestBase {

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void aMentionNotifiesTheMentionedMember() {
        UUID editorId = userIdOf(board.getEditorToken());

        JsonNode comment = comment(board.getOwnerToken(), Map.of("objectId", "obj-1", "body", "@Editor can you check this?",
                "mentions", List.of(editorId)));

        assertThat(comment.path("authorName").asString()).isEqualTo("Eval Owner");
        assertThat(comment.path("objectId").asString()).isEqualTo("obj-1");
        assertThat(comment.path("mentions").get(0).asString()).isEqualTo(editorId.toString());
        get(board.getEditorToken(), "/api/notifications")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$[0].type").isEqualTo("mention")
                .jsonPath("$[0].boardTitle").isEqualTo("Eval board")
                .jsonPath("$[0].actorName").isEqualTo("Eval Owner")
                .jsonPath("$[0].commentId").isEqualTo(comment.path("id").asString())
                .jsonPath("$[0].read").isEqualTo(false);
    }

    @Test
    void nobodyIsNotifiedAboutTheirOwnComment() {
        comment(board.getOwnerToken(), Map.of("body", "Note to self", "mentions", List.of(userIdOf(board.getOwnerToken()))));

        get(board.getOwnerToken(), "/api/notifications").expectStatus().isOk().expectBody().jsonPath("$.length()").isEqualTo(0);
    }

    @Test
    void aMentionOfSomeoneWhoCannotViewTheBoardIsDropped() {
        String outsider = signup("Outsider").getToken();

        JsonNode comment = comment(board.getOwnerToken(), Map.of("body", "Ping", "mentions", List.of(userIdOf(outsider))));

        assertThat(comment.path("mentions").size()).isZero();
        get(outsider, "/api/notifications").expectStatus().isOk().expectBody().jsonPath("$.length()").isEqualTo(0);
    }

    @Test
    void aReplyNotifiesTheOthersInTheThreadOnly() {
        String threadId = comment(board.getCommenterToken(), Map.of("body", "Should we split this?")).path("id").asString();

        JsonNode reply = comment(board.getEditorToken(), Map.of("parentId", threadId, "body", "Yes, into two notes"));

        assertThat(reply.path("parentId").asString()).isEqualTo(threadId);
        get(board.getCommenterToken(), "/api/notifications")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$[0].type").isEqualTo("reply")
                .jsonPath("$[0].preview").isEqualTo("Yes, into two notes");
        get(board.getEditorToken(), "/api/notifications").expectStatus().isOk().expectBody().jsonPath("$.length()").isEqualTo(0);
        get(board.getOwnerToken(), "/api/notifications").expectStatus().isOk().expectBody().jsonPath("$.length()").isEqualTo(0);
    }

    @Test
    void aReplyToAReplyJoinsTheFirstCommentsThread() {
        String threadId = comment(board.getCommenterToken(), Map.of("body", "First")).path("id").asString();
        String replyId = comment(board.getEditorToken(), Map.of("parentId", threadId, "body", "Second")).path("id").asString();

        JsonNode nested = comment(board.getOwnerToken(), Map.of("parentId", replyId, "body", "Third"));

        assertThat(nested.path("parentId").asString()).isEqualTo(threadId);
    }

    @Test
    void viewersCanReadButNotComment() {
        comment(board.getCommenterToken(), Map.of("body", "Visible to all"));

        expectError(post(board.getViewerToken(), Map.of("body", "Hi"), "/api/boards/{id}/comments", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
        get(board.getViewerToken(), "/api/boards/{id}/comments", board.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$[0].body").isEqualTo("Visible to all");
    }

    @Test
    void anEmptyBodyIsRejected() {
        expectError(post(board.getCommenterToken(), Map.of("body", " "), "/api/boards/{id}/comments", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
    }

    @Test
    void aCommenterResolvesAComment() {
        String commentId = comment(board.getOwnerToken(), Map.of("body", "Fix the title")).path("id").asString();

        patch(board.getCommenterToken(), Map.of("resolved", true), "/api/boards/{id}/comments/{commentId}", board.getBoardId(), commentId)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.resolved").isEqualTo(true);
    }

    @Test
    void onlyTheAuthorOrTheOwnerDeletesAComment() {
        String commentId = comment(board.getCommenterToken(), Map.of("body", "Mine")).path("id").asString();

        expectError(delete(board.getEditorToken(), "/api/boards/{id}/comments/{commentId}", board.getBoardId(), commentId),
                HttpStatus.FORBIDDEN, "forbidden");
        delete(board.getOwnerToken(), "/api/boards/{id}/comments/{commentId}", board.getBoardId(), commentId)
                .expectStatus().isNoContent();
        expectError(delete(board.getOwnerToken(), "/api/boards/{id}/comments/{commentId}", board.getBoardId(), commentId),
                HttpStatus.NOT_FOUND, "not_found");
    }

    @Test
    void notificationsCanBeMarkedRead() {
        UUID editorId = userIdOf(board.getEditorToken());
        comment(board.getOwnerToken(), Map.of("body", "One", "mentions", List.of(editorId)));
        comment(board.getOwnerToken(), Map.of("body", "Two", "mentions", List.of(editorId)));
        String newestId = json(get(board.getEditorToken(), "/api/notifications").expectStatus().isOk()).get(0).path("id").asString();

        post(board.getEditorToken(), Map.of(), "/api/notifications/{id}/read", newestId).expectStatus().isNoContent();
        get(board.getEditorToken(), "/api/notifications").expectStatus().isOk()
                .expectBody().jsonPath("$[0].read").isEqualTo(true).jsonPath("$[1].read").isEqualTo(false);

        post(board.getEditorToken(), Map.of(), "/api/notifications/read-all").expectStatus().isNoContent();
        get(board.getEditorToken(), "/api/notifications").expectStatus().isOk()
                .expectBody().jsonPath("$[1].read").isEqualTo(true);
        expectError(post(board.getOwnerToken(), Map.of(), "/api/notifications/{id}/read", newestId), HttpStatus.NOT_FOUND, "not_found");
    }

    private JsonNode comment(String token, Map<String, Object> body) {
        return json(post(token, body, "/api/boards/{id}/comments", board.getBoardId()).expectStatus().isOk());
    }
}
