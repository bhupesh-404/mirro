package com.mirro.api.user;

import com.mirro.common.security.Role;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class MemberResDto {

    private UUID userId;
    private String name;
    private String email;
    private Role role;
}
