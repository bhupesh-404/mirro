package com.mirro.api.version;

import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class VersionResDto {

    private Long id;
    private String label;
    private String kind;
    private Integer objectCount;
    private Instant createdAt;
    private String createdByName;
}
