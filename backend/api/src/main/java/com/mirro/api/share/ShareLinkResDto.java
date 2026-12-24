package com.mirro.api.share;

import com.mirro.common.security.Role;
import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ShareLinkResDto {

    private String token;
    private Role role;
    private String url;
    private Instant createdAt;
}
