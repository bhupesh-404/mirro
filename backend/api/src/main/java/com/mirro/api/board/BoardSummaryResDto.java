package com.mirro.api.board;

import com.mirro.common.security.Role;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class BoardSummaryResDto {

    private UUID id;
    private String title;
    private Role role;
    private Instant updatedAt;
}
