package com.mirro.common.events;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** The {@code type} of a {@code mirro_events} payload; also the SSE {@code event:} name. */
public enum EventType {
    AI_JOB,
    COMMENT,
    VERSION,
    NOTIFICATION;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static EventType fromValue(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
