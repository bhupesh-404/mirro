package com.mirro.common.events;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import tools.jackson.databind.JsonNode;

/** One {@code mirro_events} payload (contract section 6). {@code userId} is set only for notifications. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class MirroEvent {

    private EventType type;
    private UUID boardId;
    private UUID userId;
    private JsonNode data;
}
