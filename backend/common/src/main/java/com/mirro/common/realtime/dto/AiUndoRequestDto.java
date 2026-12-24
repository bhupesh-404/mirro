package com.mirro.common.realtime.dto;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import tools.jackson.databind.JsonNode;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiUndoRequestDto {

    private UUID jobId;
    private JsonNode undoData;
}
