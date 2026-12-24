package com.mirro.common.events;

import com.mirro.common.persistence.AiJob;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

/**
 * Publishes events with {@code pg_notify}. Inside a transaction Postgres delivers them on commit,
 * so listeners never hear about a row that was rolled back.
 */
@Component
@RequiredArgsConstructor
public class PgEventPublisher {

    public static final String EVENTS_CHANNEL = "mirro_events";
    public static final String AI_JOBS_CHANNEL = "mirro_ai_jobs";

    private final DatabaseClient databaseClient;
    private final JsonMapper jsonMapper;

    public Mono<Void> publishAiJob(AiJob job) {
        AiJobEventData data = new AiJobEventData(
                job.getId(), job.getBoardId(), job.getType(), job.getStatus(), job.getProgress(), job.getStage());
        return publish(EventType.AI_JOB, job.getBoardId(), null, data);
    }

    public Mono<Void> publishComment(UUID boardId, UUID commentId, String objectId, CommentAction action) {
        return publish(EventType.COMMENT, boardId, null, new CommentEventData(boardId, commentId, objectId, action));
    }

    public Mono<Void> publishVersion(UUID boardId) {
        return publish(EventType.VERSION, boardId, null, new VersionEventData(boardId));
    }

    public Mono<Void> publishNotification(UUID userId, UUID boardId, UUID notificationId) {
        return publish(EventType.NOTIFICATION, boardId, userId, new NotificationEventData(notificationId));
    }

    /** Wakes the AI worker; the payload is just the job id. */
    public Mono<Void> announceAiJob(UUID jobId) {
        return notify(AI_JOBS_CHANNEL, jobId.toString());
    }

    private Mono<Void> publish(EventType type, UUID boardId, UUID userId, Object data) {
        MirroEvent event = new MirroEvent(type, boardId, userId, jsonMapper.valueToTree(data));
        return notify(EVENTS_CHANNEL, jsonMapper.writeValueAsString(event));
    }

    private Mono<Void> notify(String channel, String payload) {
        return databaseClient.sql("SELECT pg_notify(:channel, :payload)")
                .bind("channel", channel)
                .bind("payload", payload)
                .then();
    }
}
