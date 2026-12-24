package com.mirro.api.ai;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class AiJobCreatedResDto {

    private UUID id;
    private AiJobType type;
    private AiJobStatus status;
}
