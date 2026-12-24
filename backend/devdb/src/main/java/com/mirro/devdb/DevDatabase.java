package com.mirro.devdb;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.concurrent.CountDownLatch;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * A real PostgreSQL for local development without Docker: {@code .\gradlew.bat :devdb:run}.
 * The binaries ship inside the zonky jar (Windows, macOS, Linux). Data lives in {@code <repo>/.devdb/pgdata}
 * and survives restarts. Stop with Ctrl+C, which shuts the server down cleanly.
 */
public final class DevDatabase {

    private static final Logger LOG = LoggerFactory.getLogger(DevDatabase.class);
    private static final int DEFAULT_PORT = 5432;
    private static final String ROLE = "mirro";
    private static final String PASSWORD = "mirro";
    private static final String DATABASE = "mirro";

    private DevDatabase() {
    }

    public static void main(String[] args) throws IOException, SQLException, InterruptedException {
        int port = Integer.parseInt(System.getenv().getOrDefault("DEVDB_PORT", String.valueOf(DEFAULT_PORT)));
        Path dataDirectory = Path.of(".devdb", "pgdata").toAbsolutePath();
        Files.createDirectories(dataDirectory);

        EmbeddedPostgres postgres = EmbeddedPostgres.builder()
                .setPort(port)
                .setDataDirectory(dataDirectory)
                .setCleanDataDirectory(false)
                .start();
        Runtime.getRuntime().addShutdownHook(new Thread(() -> stop(postgres)));
        createRoleAndDatabase(postgres);

        LOG.info("Dev database ready on port {} (data in {})", port, dataDirectory);
        LOG.info("Connect with user/password/database {}/{}/{}. Press Ctrl+C to stop.", ROLE, PASSWORD, DATABASE);
        new CountDownLatch(1).await();
    }

    /** Idempotent: a second run finds the role and database already there. */
    private static void createRoleAndDatabase(EmbeddedPostgres postgres) throws SQLException {
        try (Connection connection = postgres.getPostgresDatabase().getConnection();
             Statement statement = connection.createStatement()) {
            if (!exists(statement, "SELECT 1 FROM pg_roles WHERE rolname = '" + ROLE + "'")) {
                statement.execute("CREATE ROLE " + ROLE + " LOGIN PASSWORD '" + PASSWORD + "'");
            }
            if (!exists(statement, "SELECT 1 FROM pg_database WHERE datname = '" + DATABASE + "'")) {
                statement.execute("CREATE DATABASE " + DATABASE + " OWNER " + ROLE);
            }
        }
    }

    private static boolean exists(Statement statement, String query) throws SQLException {
        try (ResultSet rows = statement.executeQuery(query)) {
            return rows.next();
        }
    }

    private static void stop(EmbeddedPostgres postgres) {
        try {
            postgres.close();
        } catch (IOException e) {
            LOG.warn("Could not stop the dev database cleanly", e);
        }
    }
}
