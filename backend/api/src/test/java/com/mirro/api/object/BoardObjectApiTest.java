package com.mirro.api.object;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.BodyInserters;
import reactor.core.publisher.Flux;
import tools.jackson.databind.JsonNode;

/** Contract 5.1: role checks happen here, the object itself goes to the realtime engine. */
class BoardObjectApiTest extends ApiTestBase {

    private static final Map<String, Object> STICKY = Map.of("type", "sticky", "x", 10, "y", 20, "text", "Idea", "votes", 3);

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void listingWithoutATokenIsUnauthorized() {
        expectError(client.get().uri("/api/boards/{id}/objects", board.getBoardId()).exchange(), HttpStatus.UNAUTHORIZED, "unauthorized");
        ENGINE.assertNotCalled();
    }

    @Test
    void writingWithoutATokenIsUnauthorized() {
        expectError(client.post().uri("/api/boards/{id}/objects", board.getBoardId()).bodyValue(STICKY).exchange(),
                HttpStatus.UNAUTHORIZED, "unauthorized");
        ENGINE.assertNotCalled();
    }

    @Test
    void viewersAndCommentersCannotCreateChangeOrDelete() {
        for (String token : new String[] {board.getViewerToken(), board.getCommenterToken()}) {
            expectError(post(token, STICKY, "/api/boards/{id}/objects", board.getBoardId()), HttpStatus.FORBIDDEN, "forbidden");
            expectError(patch(token, Map.of("x", 1), "/api/boards/{id}/objects/{objectId}", board.getBoardId(), "obj-1"),
                    HttpStatus.FORBIDDEN, "forbidden");
            expectError(delete(token, "/api/boards/{id}/objects/{objectId}", board.getBoardId(), "obj-1"),
                    HttpStatus.FORBIDDEN, "forbidden");
        }
        ENGINE.assertNotCalled();
    }

    @Test
    void anEditorsCreateIsForwardedWithTheirUserIdAndEveryField() {
        ENGINE.respond(200, "{\"id\":\"V1StGXR8_Z5jdHi6B-myT\"}");

        post(board.getEditorToken(), STICKY, "/api/boards/{id}/objects", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.id").isEqualTo("V1StGXR8_Z5jdHi6B-myT");

        RecordedRequest request = ENGINE.takeRequest();
        assertThat(request.getMethod()).isEqualTo("POST");
        assertThat(request.getPath()).isEqualTo("/internal/boards/" + board.getBoardId() + "/objects");
        assertThat(request.getHeader("X-Internal-Secret")).isEqualTo(INTERNAL_SECRET);
        JsonNode body = jsonMapper.readTree(request.getBody().readUtf8());
        assertThat(body.path("userId").asString()).isEqualTo(userIdOf(board.getEditorToken()).toString());
        assertThat(body.path("object").path("type").asString()).isEqualTo("sticky");
        assertThat(body.path("object").path("votes").asInt()).isEqualTo(3);
    }

    @Test
    void anOwnersPatchReturnsTheFullUpdatedObject() {
        ENGINE.respond(200, "{\"object\":{\"id\":\"obj-1\",\"type\":\"sticky\",\"x\":40,\"text\":\"Moved\"}}");

        patch(board.getOwnerToken(), Map.of("x", 40), "/api/boards/{id}/objects/{objectId}", board.getBoardId(), "obj-1")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.id").isEqualTo("obj-1")
                .jsonPath("$.x").isEqualTo(40)
                .jsonPath("$.object").doesNotExist();

        JsonNode body = jsonMapper.readTree(ENGINE.takeRequest().getBody().readUtf8());
        assertThat(body.path("patch").path("x").asInt()).isEqualTo(40);
    }

    @Test
    void deleteAnswersNoContentAndTellsTheEngineWhoDeleted() {
        ENGINE.respondNoContent();

        delete(board.getEditorToken(), "/api/boards/{id}/objects/{objectId}", board.getBoardId(), "obj-1")
                .expectStatus().isNoContent();

        RecordedRequest request = ENGINE.takeRequest();
        assertThat(request.getMethod()).isEqualTo("DELETE");
        assertThat(jsonMapper.readTree(request.getBody().readUtf8()).path("userId").asString())
                .isEqualTo(userIdOf(board.getEditorToken()).toString());
    }

    @Test
    void anUnknownTypeIsRejectedBeforeReachingTheEngine() {
        expectError(post(board.getEditorToken(), Map.of("type", "triangle"), "/api/boards/{id}/objects", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
        expectError(post(board.getEditorToken(), Map.of("x", 1), "/api/boards/{id}/objects", board.getBoardId()),
                HttpStatus.BAD_REQUEST, "bad_request");
        ENGINE.assertNotCalled();
    }

    @Test
    void theEnginesValidationErrorComesBackAsBadRequest() {
        ENGINE.respond(400, "{\"error\":\"bad_request\",\"message\":\"x must be a number\"}");

        post(board.getEditorToken(), Map.of("type", "sticky", "x", "left"), "/api/boards/{id}/objects", board.getBoardId())
                .expectStatus().isBadRequest()
                .expectBody()
                .jsonPath("$.error").isEqualTo("bad_request")
                .jsonPath("$.message").isEqualTo("x must be a number");
    }

    @Test
    void aMissingObjectComesBackAsNotFound() {
        ENGINE.respond(404, "{\"error\":\"not_found\",\"message\":\"Object not found\"}");

        expectError(patch(board.getEditorToken(), Map.of("x", 1), "/api/boards/{id}/objects/{objectId}", board.getBoardId(), "gone"),
                HttpStatus.NOT_FOUND, "not_found");
    }

    @Test
    void aViewerListsObjectsWithTheirExtraKeys() {
        ENGINE.respond(200, "{\"objects\":[{\"id\":\"a\",\"type\":\"sticky\",\"z\":1,\"votes\":3},{\"id\":\"b\",\"type\":\"rect\",\"z\":2}]}");

        get(board.getViewerToken(), "/api/boards/{id}/objects", board.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.objects.length()").isEqualTo(2)
                .jsonPath("$.objects[0].votes").isEqualTo(3)
                .jsonPath("$.objects[1].id").isEqualTo("b");
    }

    /** An id that cannot be a board is simply an unknown board, on every object route. */
    @Test
    void aBoardIdThatIsNotAUuidIsNotFound() {
        expectError(get(board.getViewerToken(), "/api/boards/{id}/objects", "not-a-board"), HttpStatus.NOT_FOUND, "not_found");
        expectError(post(board.getEditorToken(), STICKY, "/api/boards/{id}/objects", "not-a-board"), HttpStatus.NOT_FOUND, "not_found");
        expectError(patch(board.getEditorToken(), Map.of("x", 1), "/api/boards/{id}/objects/{objectId}", "not-a-board", "obj-1"),
                HttpStatus.NOT_FOUND, "not_found");
        expectError(delete(board.getEditorToken(), "/api/boards/{id}/objects/{objectId}", "not-a-board", "obj-1"),
                HttpStatus.NOT_FOUND, "not_found");
        ENGINE.assertNotCalled();
    }

    /** Test clients often send JSON without a Content-Type, or with curl -d's form type: still JSON here. */
    @Test
    void aJsonBodyWithoutAJsonContentTypeIsStillRead() {
        ENGINE.respond(200, "{\"id\":\"no-header\"}");
        ENGINE.respond(200, "{\"id\":\"form-header\"}");
        ENGINE.respond(200, "{\"object\":{\"id\":\"no-header\",\"x\":5}}");
        String sticky = "{\"type\":\"sticky\",\"x\":10}";

        client.post().uri("/api/boards/{id}/objects", board.getBoardId())
                .headers(headers -> headers.setBearerAuth(board.getEditorToken()))
                .body(BodyInserters.fromDataBuffers(Flux.just(DefaultDataBufferFactory.sharedInstance.wrap(
                        sticky.getBytes(StandardCharsets.UTF_8)))))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.id").isEqualTo("no-header");
        client.post().uri("/api/boards/{id}/objects", board.getBoardId())
                .headers(headers -> headers.setBearerAuth(board.getEditorToken()))
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .bodyValue(sticky)
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.id").isEqualTo("form-header");
        client.patch().uri("/api/boards/{id}/objects/{objectId}", board.getBoardId(), "no-header")
                .headers(headers -> headers.setBearerAuth(board.getEditorToken()))
                .contentType(MediaType.TEXT_PLAIN)
                .bodyValue("{\"x\":5}")
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.x").isEqualTo(5);

        assertThat(jsonMapper.readTree(ENGINE.takeRequest().getBody().readUtf8()).path("object").path("x").asInt()).isEqualTo(10);
    }

    @Test
    void aBodyThatIsNotJsonIsStillABadRequest() {
        expectError(client.post().uri("/api/boards/{id}/objects", board.getBoardId())
                        .headers(headers -> headers.setBearerAuth(board.getEditorToken()))
                        .contentType(MediaType.TEXT_PLAIN)
                        .bodyValue("type=sticky")
                        .exchange(),
                HttpStatus.BAD_REQUEST, "bad_request");
        ENGINE.assertNotCalled();
    }

    @Test
    void someoneOutsideTheBoardIsForbiddenAndAnUnknownBoardIsNotFound() {
        String outsider = signup("Outsider").getToken();

        expectError(get(outsider, "/api/boards/{id}/objects", board.getBoardId()), HttpStatus.FORBIDDEN, "forbidden");
        expectError(get(outsider, "/api/boards/{id}/objects", UUID.randomUUID()), HttpStatus.NOT_FOUND, "not_found");
        ENGINE.assertNotCalled();
    }
}
