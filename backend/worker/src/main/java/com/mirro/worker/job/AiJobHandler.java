package com.mirro.worker.job;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.board.BoardItem;
import java.util.List;
import reactor.core.publisher.Mono;

/**
 * One AI feature, one per job type: asks the AI, then turns the answer into a plan. Nothing is written here.
 * To add a feature, write a package under {@code com.mirro.worker.feature} with a Spring bean implementing this
 * interface, its prompt, its answer record and its offline answer. No provider and nothing in this package changes.
 */
public interface AiJobHandler {

    AiJobType type();

    Mono<JobPlan> plan(AiJob job, List<BoardItem> board);
}
