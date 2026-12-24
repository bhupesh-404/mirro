package com.mirro.common.realtime.dto;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import tools.jackson.databind.JsonNode;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiApplyResDto {

    private List<String> created;
    private List<String> updated;
    private List<String> deleted;
    /** Opaque to Java: stored in {@code ai_jobs.undo_data} and sent back unchanged on undo. */
    private JsonNode undoData;
}
