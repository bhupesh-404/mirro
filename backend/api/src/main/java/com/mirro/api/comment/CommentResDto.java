package com.mirro.api.comment;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class CommentResDto {

    private UUID id;
    private String objectId;
    private UUID parentId;
    private UUID authorId;
    private String authorName;
    private String body;
    private List<UUID> mentions;
    private Boolean resolved;
    private Instant createdAt;
}
