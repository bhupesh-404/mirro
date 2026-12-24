package com.mirro.common.events;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class CommentEventData {

    private UUID boardId;
    private UUID commentId;
    private String objectId;
    private CommentAction action;
}
