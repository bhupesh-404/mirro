package com.mirro.worker.job;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.board.BoardItem;
import java.util.List;
import reactor.core.publisher.Mono;

/** One per job type: asks the AI, then turns the answer into a plan. Nothing is written here. */
public interface AiJobHandler {

    AiJobType type();

    Mono<JobPlan> plan(AiJob job, List<BoardItem> board);
}
