package com.mirro.api.version;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.api.ApiTestBase;
import com.mirro.api.eval.EvalSessionResDto;
import java.util.Map;
import java.util.UUID;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.r2dbc.core.DatabaseClient;
import tools.jackson.databind.JsonNode;

class VersionApiTest extends ApiTestBase {

    @Autowired
    private DatabaseClient db;

    private EvalSessionResDto board;

    @BeforeEach
    void newSession() {
        board = newBoard();
    }

    @Test
    void listsTheEnginesSnapshotsNewestFirst() {
        UUID ownerId = userIdOf(board.getOwnerToken());
        insertSnapshot("auto", null, null);
        insertSnapshot("manual", "Before workshop", ownerId);

        get(board.getViewerToken(), "/api/boards/{id}/versions", board.getBoardId())
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(2)
                .jsonPath("$[0].kind").isEqualTo("manual")
                .jsonPath("$[0].label").isEqualTo("Before workshop")
                .jsonPath("$[0].createdByName").isEqualTo("Eval Owner")
                .jsonPath("$[0].objectCount").isEqualTo(3)
                .jsonPath("$[1].kind").isEqualTo("auto");
    }

    @Test
    void savingAVersionAsksTheEngineForASnapshot() {
        ENGINE.respond(200, "{\"id\":57}");

        post(board.getEditorToken(), Map.of("label", "Checkpoint"), "/api/boards/{id}/versions", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.id").isEqualTo(57);

        RecordedRequest request = ENGINE.takeRequest();
        assertThat(request.getPath()).isEqualTo("/internal/boards/" + board.getBoardId() + "/versions");
        JsonNode body = jsonMapper.readTree(request.getBody().readUtf8());
        assertThat(body.path("label").asString()).isEqualTo("Checkpoint");
        assertThat(body.path("userId").asString()).isEqualTo(userIdOf(board.getEditorToken()).toString());
    }

    @Test
    void restoringGoesThroughTheEngine() {
        ENGINE.respond(200, "{\"restored\":true}");

        post(board.getEditorToken(), Map.of(), "/api/boards/{id}/versions/{versionId}/restore", board.getBoardId(), 57)
                .expectStatus().isOk()
                .expectBody().jsonPath("$.restored").isEqualTo(true);

        assertThat(ENGINE.takeRequest().getPath()).isEqualTo("/internal/boards/" + board.getBoardId() + "/versions/57/restore");
    }

    @Test
    void viewersCannotSaveOrRestore() {
        expectError(post(board.getViewerToken(), Map.of("label", "x"), "/api/boards/{id}/versions", board.getBoardId()),
                HttpStatus.FORBIDDEN, "forbidden");
        expectError(post(board.getCommenterToken(), Map.of(), "/api/boards/{id}/versions/{versionId}/restore", board.getBoardId(), 1),
                HttpStatus.FORBIDDEN, "forbidden");
        ENGINE.assertNotCalled();
    }

    @Test
    void aBoardWithoutSnapshotsListsNone() {
        get(board.getViewerToken(), "/api/boards/{id}/versions", board.getBoardId())
                .expectStatus().isOk()
                .expectBody().jsonPath("$.length()").isEqualTo(0);
    }

    private void insertSnapshot(String kind, String label, UUID createdBy) {
        DatabaseClient.GenericExecuteSpec insert = db.sql("""
                        INSERT INTO board_snapshots (board_id, data, upto_update_id, label, kind, object_count, created_by)
                        VALUES (:boardId, :data, 0, :label, :kind, 3, :createdBy)""")
                .bind("boardId", board.getBoardId())
                .bind("data", new byte[] {0})
                .bind("kind", kind);
        insert = label == null ? insert.bindNull("label", String.class) : insert.bind("label", label);
        insert = createdBy == null ? insert.bindNull("createdBy", UUID.class) : insert.bind("createdBy", createdBy);
        insert.then().block();
    }
}
