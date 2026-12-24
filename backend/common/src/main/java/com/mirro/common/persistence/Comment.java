package com.mirro.common.persistence;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Table;

@Data
@AllArgsConstructor
@NoArgsConstructor
@Table("comments")
public class Comment {

    @Id
    private UUID id;
    private UUID boardId;
    /** The board object the comment is pinned to, or null for a board-level comment. */
    private String objectId;
    /** The thread's first comment; null for that first comment itself. */
    private UUID parentId;
    private UUID authorId;
    private String body;
    private List<UUID> mentions;
    private Boolean resolved;
    private Instant createdAt;
}
