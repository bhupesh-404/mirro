package com.mirro.api.workspace;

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
@Table("workspaces")
public class Workspace {

    @Id
    private UUID id;
    private String name;
    private UUID ownerId;
    private Instant createdAt;
}
