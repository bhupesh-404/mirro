package com.mirro.common.ai;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** queued -> running -> succeeded | failed; a succeeded job can become undone. */
public enum AiJobStatus {
    QUEUED,
    RUNNING,
    SUCCEEDED,
    FAILED,
    UNDONE;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static AiJobStatus fromValue(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
