package com.mirro.api.ai.feature;

import com.mirro.api.ai.AiJobRequestDto;
import com.mirro.common.ai.AiJobType;

/** What the API has to know about one AI feature. One Spring bean per job type; the work itself is in the worker. */
public interface AiFeatureRules {

    AiJobType type();

    /** Throws bad_request when the request lacks something this feature needs (contract 5.6). */
    default void checkInput(AiJobRequestDto request) {
    }

    /** What a finished job leaves behind, which decides how it is undone. */
    default AiEffect effect() {
        return AiEffect.BOARD_EDIT;
    }
}
