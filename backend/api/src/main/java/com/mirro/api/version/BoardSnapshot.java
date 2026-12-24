package com.mirro.api.version;

import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Table;

/** Read-only view of a snapshot row. The realtime engine writes them; the Yjs bytes are not mapped. */
@Data
@AllArgsConstructor
@NoArgsConstructor
@Table("board_snapshots")
public class BoardSnapshot {

    @Id
    private Long id;
    private UUID boardId;
    private String label;
    private String kind;
    private Integer objectCount;
    private UUID createdBy;
    private Instant createdAt;
}
