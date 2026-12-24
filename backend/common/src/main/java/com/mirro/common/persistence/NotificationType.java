package com.mirro.common.persistence;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum NotificationType {
    /** You were @mentioned. */
    MENTION,
    /** Someone replied in a thread you wrote in. */
    REPLY;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
