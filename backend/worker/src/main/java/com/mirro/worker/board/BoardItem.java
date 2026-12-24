package com.mirro.worker.board;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.apache.commons.lang3.StringUtils;

/**
 * The fields of a board object (contract section 4) that the AI jobs use. A free connector may have a
 * negative {@code w}/{@code h}, so the edge helpers take the min/max of both ends.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record BoardItem(String id, String type, double x, double y, double w, double h, double z, String text) {

    public boolean isSticky() {
        return "sticky".equals(type);
    }

    public boolean hasText() {
        return StringUtils.isNotBlank(text);
    }

    public double left() {
        return Math.min(x, x + w);
    }

    public double right() {
        return Math.max(x, x + w);
    }

    public double top() {
        return Math.min(y, y + h);
    }

    public double width() {
        return Math.abs(w);
    }

    public double height() {
        return Math.abs(h);
    }
}
