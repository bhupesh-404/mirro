package com.mirro.common.realtime;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Arrays;
import java.util.Locale;

/** Board object types (contract section 4). */
public enum ObjectType {
    STICKY,
    RECT,
    ELLIPSE,
    TEXT,
    CONNECTOR,
    FRAME;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    public static boolean isKnown(String value) {
        return Arrays.stream(values()).anyMatch(type -> type.value().equals(value));
    }
}
