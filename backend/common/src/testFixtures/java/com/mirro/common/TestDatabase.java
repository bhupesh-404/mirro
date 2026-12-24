package com.mirro.common;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import org.flywaydb.core.Flyway;

/**
 * One embedded PostgreSQL per test JVM (no Docker needed), migrated with the API's Flyway scripts and
 * reachable as role/database {@code mirro}. Tests seed their own rows with random ids, so they never collide.
 */
public final class TestDatabase {

    public static final String NAME = "mirro";
    public static final String USER = "mirro";
    public static final String PASSWORD = "mirro";

    private static EmbeddedPostgres postgres;

    private TestDatabase() {
    }

    public static synchronized int port() {
        if (postgres == null) {
            postgres = start();
        }
        return postgres.getPort();
    }

    public static String jdbcUrl() {
        return "jdbc:postgresql://localhost:" + port() + "/" + NAME;
    }

    public static String r2dbcUrl() {
        return "r2dbc:postgresql://localhost:" + port() + "/" + NAME;
    }

    private static EmbeddedPostgres start() {
        try {
            EmbeddedPostgres started = EmbeddedPostgres.builder().start();
            createRoleAndDatabase(started);
            Runtime.getRuntime().addShutdownHook(new Thread(() -> close(started)));
            Flyway.configure()
                    .dataSource("jdbc:postgresql://localhost:" + started.getPort() + "/" + NAME, USER, PASSWORD)
                    .locations("filesystem:" + System.getProperty("mirro.migrations"))
                    .load()
                    .migrate();
            return started;
        } catch (IOException e) {
            throw new UncheckedIOException("Could not start the embedded PostgreSQL", e);
        }
    }

    private static void createRoleAndDatabase(EmbeddedPostgres started) {
        try (Connection connection = started.getPostgresDatabase().getConnection();
             Statement statement = connection.createStatement()) {
            statement.execute("CREATE ROLE " + USER + " LOGIN PASSWORD '" + PASSWORD + "'");
            statement.execute("CREATE DATABASE " + NAME + " OWNER " + USER);
        } catch (SQLException e) {
            throw new IllegalStateException("Could not create the test database", e);
        }
    }

    private static void close(EmbeddedPostgres started) {
        try {
            started.close();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
