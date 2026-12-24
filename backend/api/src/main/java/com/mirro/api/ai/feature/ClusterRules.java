package com.mirro.api.ai.feature;

import static java.util.Objects.isNull;

import com.mirro.api.ai.AiJobRequestDto;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.error.MirroException;
import org.springframework.stereotype.Component;

@Component
class ClusterRules implements AiFeatureRules {

    @Override
    public AiJobType type() {
        return AiJobType.CLUSTER;
    }

    @Override
    public void checkInput(AiJobRequestDto request) {
        if (isNull(request.getObjectIds()) || request.getObjectIds().stream().distinct().count() < 2) {
            throw MirroException.badRequest("Select at least 2 sticky notes to cluster");
        }
    }
}
