package com.mirro.api.user;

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
@Table("users")
public class UserAccount {

    @Id
    private UUID id;
    private String email;
    private String name;
    private String passwordHash;
    private Instant createdAt;
}
