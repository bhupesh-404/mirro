package com.mirro.common.events;

import com.mirro.common.config.DatabaseProperties;
import io.r2dbc.postgresql.PostgresqlConnectionConfiguration;
import io.r2dbc.postgresql.PostgresqlConnectionFactory;
import io.r2dbc.postgresql.api.Notification;
import io.r2dbc.postgresql.api.PostgresqlConnection;
import io.r2dbc.postgresql.api.PostgresqlResult;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.Disposable;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import reactor.util.retry.Retry;

/**
 * Holds one dedicated, non-pooled connection that runs {@code LISTEN <channel>} and fans every payload out
 * to all current subscribers. A pooled connection would not do: the pool may hand it to someone else.
 * When the connection drops it reconnects with backoff; payloads sent while it is down are lost, so every
 * successful reconnect is announced on {@link #reconnects()} and listeners can catch up another way.
 */
public class PgEventListener {

    private static final Logger LOG = LoggerFactory.getLogger(PgEventListener.class);
    private static final Duration FIRST_RETRY_DELAY = Duration.ofSeconds(1);
    private static final Duration MAX_RETRY_DELAY = Duration.ofSeconds(30);

    private final PostgresqlConnectionFactory connectionFactory;
    private final String channel;
    private final Sinks.Many<String> payloads = Sinks.many().multicast().directBestEffort();
    private final Sinks.Many<Long> reconnects = Sinks.many().multicast().directBestEffort();
    private final AtomicLong listens = new AtomicLong();
    private Disposable subscription;

    public PgEventListener(DatabaseProperties database, String channel) {
        this.connectionFactory = new PostgresqlConnectionFactory(PostgresqlConnectionConfiguration.builder()
                .host(database.host())
                .port(database.port())
                .database(database.name())
                .username(database.user())
                .password(database.password())
                .build());
        this.channel = channel;
    }

    /** Hot stream of notification payloads; late subscribers only see what arrives after they subscribe. */
    public Flux<String> payloads() {
        return payloads.asFlux();
    }

    /**
     * Hot stream with one element each time LISTEN works again after the connection was lost (not for the first
     * LISTEN at startup). Anything published while it was down was missed.
     */
    public Flux<Long> reconnects() {
        return reconnects.asFlux();
    }

    /**
     * An empty element means "LISTEN is in place": it is not a payload, but it resets the retry backoff
     * ({@code transientErrors}), so the next outage starts again from a 1 s delay instead of the maximum.
     */
    @PostConstruct
    void start() {
        subscription = Flux.usingWhen(connectionFactory.create(), this::listen, PostgresqlConnection::close)
                .doOnError(error -> LOG.warn("LISTEN {} lost: {}", channel, error.getMessage()))
                .retryWhen(Retry.backoff(Long.MAX_VALUE, FIRST_RETRY_DELAY).maxBackoff(MAX_RETRY_DELAY).transientErrors(true))
                .subscribe(signal -> signal.ifPresentOrElse(payloads::tryEmitNext, this::listening));
    }

    @PreDestroy
    void stop() {
        subscription.dispose();
    }

    private Flux<Optional<String>> listen(PostgresqlConnection connection) {
        return connection.createStatement("LISTEN " + channel)
                .execute()
                .flatMap(PostgresqlResult::getRowsUpdated)
                .then(Mono.just(Optional.<String>empty()))
                .concatWith(connection.getNotifications().mapNotNull(Notification::getParameter).map(Optional::of))
                // The notification stream completes when the server closes the connection: treat it as a failure so we reconnect.
                .concatWith(Mono.error(new IllegalStateException("LISTEN connection closed")));
    }

    private void listening() {
        long count = listens.incrementAndGet();
        if (count == 1) {
            LOG.info("Listening on {}", channel);
            return;
        }
        LOG.info("Listening on {} again; events sent meanwhile were missed", channel);
        reconnects.tryEmitNext(count);
    }
}
