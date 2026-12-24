package com.mirro.api.board;

import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Row of the board role lookup; {@code role} is null when the user has no access. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class BoardAccess {

    private UUID boardId;
    private Role role;
}
