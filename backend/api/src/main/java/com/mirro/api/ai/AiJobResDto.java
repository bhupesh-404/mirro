package com.mirro.api.ai;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import tools.jackson.databind.JsonNode;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiJobResDto {

    private UUID id;
    private AiJobType type;
    private AiJobStatus status;
    private Integer progress;
    private String stage;
    private JsonNode result;
    private String error;
    private String userName;
    private Instant createdAt;
}
