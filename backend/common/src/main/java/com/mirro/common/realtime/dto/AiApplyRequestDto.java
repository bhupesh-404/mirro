package com.mirro.common.realtime.dto;

import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiApplyRequestDto {

    private UUID jobId;
    private List<AiOperation> operations;
}
