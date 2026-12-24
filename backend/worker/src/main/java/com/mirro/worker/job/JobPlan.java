package com.mirro.worker.job;

import com.mirro.common.realtime.dto.AiOperation;
import java.util.List;

/** What a job wants done, decided before anything is written. */
public sealed interface JobPlan {

    /** Changes to the board document, applied by the engine in one transaction; {@code result} goes into the job row. */
    record BoardEdit(List<AiOperation> operations, Object result) implements JobPlan {
    }

    /** Comments by "Mirro AI"; the job's result lists their ids. */
    record AiComments(List<DraftComment> comments) implements JobPlan {
    }

    record DraftComment(String objectId, String body) {
    }
}
