package com.mirro.api.share;

import com.mirro.common.security.Role;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ShareLinkRequestDto {

    @NotNull
    private Role role;
}
