package com.mirro.api.workspace;

import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Row of the workspace role lookup; {@code role} is null when the user is not a member. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class WorkspaceAccess {

    private UUID workspaceId;
    private Role role;
}
