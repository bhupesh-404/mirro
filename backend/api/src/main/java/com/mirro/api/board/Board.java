package com.mirro.api.board;

import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Table;

/** Board metadata only: the objects on a board live in the realtime engine's Yjs document, never here. */
@Data
@AllArgsConstructor
@NoArgsConstructor
@Table("boards")
public class Board {

    @Id
    private UUID id;
    private UUID workspaceId;
    private String title;
    private UUID createdBy;
    private Instant createdAt;
    private Instant updatedAt;
}
