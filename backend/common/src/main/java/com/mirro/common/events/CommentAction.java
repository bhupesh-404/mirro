package com.mirro.common.events;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum CommentAction {
    CREATED,
    UPDATED,
    DELETED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
