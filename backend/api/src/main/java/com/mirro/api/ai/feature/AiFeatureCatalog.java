package com.mirro.api.ai.feature;

import com.mirro.common.ai.AiJobType;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Finds the rules of a job type. A type without rules stops the API at startup, not at a user's request. */
@Component
public class AiFeatureCatalog {

    private final Map<AiJobType, AiFeatureRules> rules = new EnumMap<>(AiJobType.class);

    public AiFeatureCatalog(List<AiFeatureRules> features) {
        features.forEach(feature -> rules.put(feature.type(), feature));
        for (AiJobType type : AiJobType.values()) {
            if (!rules.containsKey(type)) {
                throw new IllegalStateException("No AiFeatureRules bean for AI job type " + type.value());
            }
        }
    }

    public AiFeatureRules of(AiJobType type) {
        return rules.get(type);
    }
}
