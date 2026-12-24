package com.mirro.worker.job;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

/** Every state change of a running job is saved and then announced on {@code mirro_events}, so browsers follow along. */
@Component
@RequiredArgsConstructor
class JobProgress {

    static final String FAILED_STAGE = "Failed";
    static final int MAX_ERROR_LENGTH = 300;

    private final AiJobRepository aiJobRepository;
    private final PgEventPublisher eventPublisher;
    private final JsonMapper jsonMapper;

    Mono<AiJob> advance(AiJob job, JobStage stage) {
        job.setProgress(stage.progress());
        job.setStage(stage.label());
        return saveAndAnnounce(job);
    }

    Mono<AiJob> succeed(AiJob job, JobOutcome outcome) {
        job.setStatus(AiJobStatus.SUCCEEDED);
        job.setProgress(JobStage.DONE.progress());
        job.setStage(JobStage.DONE.label());
        job.setResult(jsonMapper.valueToTree(outcome.result()));
        job.setUndoData(outcome.undoData());
        job.setFinishedAt(Instant.now());
        return saveAndAnnounce(job);
    }

    Mono<AiJob> fail(AiJob job, String error) {
        job.setStatus(AiJobStatus.FAILED);
        job.setStage(FAILED_STAGE);
        job.setError(StringUtils.abbreviate(error, MAX_ERROR_LENGTH));
        job.setFinishedAt(Instant.now());
        return saveAndAnnounce(job);
    }

    /** The touch time tells worker recovery that this job is alive (see {@code JobRecovery}). */
    private Mono<AiJob> saveAndAnnounce(AiJob job) {
        job.setUpdatedAt(Instant.now());
        return aiJobRepository.save(job).delayUntil(eventPublisher::publishAiJob);
    }
}
