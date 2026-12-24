package com.mirro.api.ai.feature;

import com.mirro.common.ai.AiJobType;
import org.springframework.stereotype.Component;

/** Reads the whole board, so it needs no input. */
@Component
class SummaryRules implements AiFeatureRules {

    @Override
    public AiJobType type() {
        return AiJobType.SUMMARY;
    }
}
