package com.mirro.common.ai;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum AiJobType {
    CLUSTER,
    DIAGRAM,
    SUMMARY,
    CRITIQUE;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static AiJobType fromValue(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
