package com.mirro.common.persistence;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Table;
import tools.jackson.databind.JsonNode;

@Data
@AllArgsConstructor
@NoArgsConstructor
@Table("ai_jobs")
public class AiJob {

    @Id
    private UUID id;
    private UUID boardId;
    private UUID userId;
    private AiJobType type;
    private AiJobStatus status;
    private Integer progress;
    private String stage;
    private JsonNode input;
    private JsonNode result;
    private JsonNode undoData;
    private String error;
    private Instant createdAt;
    private Instant startedAt;
    private Instant finishedAt;
    /** Last time anyone saved the row. A running job not touched for a while at worker startup was interrupted. */
    private Instant updatedAt;
}
