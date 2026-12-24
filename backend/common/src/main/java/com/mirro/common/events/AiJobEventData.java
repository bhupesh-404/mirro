package com.mirro.common.events;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiJobEventData {

    private UUID jobId;
    private UUID boardId;
    private AiJobType type;
    private AiJobStatus status;
    private Integer progress;
    private String stage;
}
