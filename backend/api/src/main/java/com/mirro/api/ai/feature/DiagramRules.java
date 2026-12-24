package com.mirro.api.ai.feature;

import com.mirro.api.ai.AiJobRequestDto;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.error.MirroException;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

@Component
class DiagramRules implements AiFeatureRules {

    @Override
    public AiJobType type() {
        return AiJobType.DIAGRAM;
    }

    @Override
    public void checkInput(AiJobRequestDto request) {
        if (StringUtils.isBlank(request.getPrompt())) {
            throw MirroException.badRequest("Describe the diagram in prompt");
        }
    }
}
