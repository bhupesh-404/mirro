package com.mirro.api.share;

import com.mirro.common.security.Role;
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
@Table("share_links")
public class ShareLink {

    @Id
    private String token;
    private UUID boardId;
    private Role role;
    private UUID createdBy;
    private Instant createdAt;
    private Boolean revoked;
}
