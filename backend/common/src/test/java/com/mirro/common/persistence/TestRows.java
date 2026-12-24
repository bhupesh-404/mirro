package com.mirro.common.persistence;

import java.util.UUID;
import org.springframework.r2dbc.core.DatabaseClient;
import reactor.core.publisher.Mono;

/** Inserts the minimum rows a test needs: a user who owns a workspace with one board. */
final class TestRows {

    record SeededBoard(UUID userId, UUID boardId) {
    }

    private TestRows() {
    }

    static SeededBoard newBoard(DatabaseClient db) {
        UUID userId = insertReturningId(db, "INSERT INTO users (email, name, password_hash) VALUES ('"
                + UUID.randomUUID() + "@test.mirro', 'Test user', '!') RETURNING id");
        UUID workspaceId = insertReturningId(db, "INSERT INTO workspaces (name, owner_id) VALUES ('Test', '"
                + userId + "') RETURNING id");
        UUID boardId = insertReturningId(db, "INSERT INTO boards (workspace_id, title, created_by) VALUES ('"
                + workspaceId + "', 'Test board', '" + userId + "') RETURNING id");
        return new SeededBoard(userId, boardId);
    }

    private static UUID insertReturningId(DatabaseClient db, String sql) {
        return db.sql(sql).map(row -> row.get("id", UUID.class)).one().blockOptional().orElseThrow();
    }

    static Mono<Long> execute(DatabaseClient db, String sql) {
        return db.sql(sql).fetch().rowsUpdated();
    }
}
