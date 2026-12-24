package com.mirro.api.board;

import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class BoardResDto {

    private UUID id;
    private String title;
    private UUID workspaceId;
    private Role role;
}
