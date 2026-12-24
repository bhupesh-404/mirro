package com.mirro.api.notification;

import com.mirro.common.persistence.NotificationType;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Table;

@Data
@AllArgsConstructor
@NoArgsConstructor
@Table("notifications")
public class Notification {

    @Id
    private UUID id;
    private UUID userId;
    private UUID boardId;
    private UUID commentId;
    private NotificationType type;
    private UUID actorId;
    private String preview;
    private Instant readAt;
    private Instant createdAt;
}
