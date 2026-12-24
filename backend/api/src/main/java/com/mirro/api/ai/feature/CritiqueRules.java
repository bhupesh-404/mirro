package com.mirro.api.ai.feature;

import com.mirro.common.ai.AiJobType;
import org.springframework.stereotype.Component;

/** Reads the whole board, so it needs no input, and only leaves comments. */
@Component
class CritiqueRules implements AiFeatureRules {

    @Override
    public AiJobType type() {
        return AiJobType.CRITIQUE;
    }

    @Override
    public AiEffect effect() {
        return AiEffect.COMMENTS;
    }
}
