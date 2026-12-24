package com.mirro.common.realtime.dto;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class CreateVersionRequestDto {

    private UUID userId;
    private String label;
}
