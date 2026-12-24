package com.mirro.api.share;

import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class SharePreviewResDto {

    private UUID boardId;
    private String boardTitle;
    private Role role;
}
