package com.mirro.api.notification;

import com.mirro.common.persistence.NotificationType;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class NotificationResDto {

    private UUID id;
    private NotificationType type;
    private UUID boardId;
    private String boardTitle;
    private UUID commentId;
    private String actorName;
    private String preview;
    private Boolean read;
    private Instant createdAt;
}
