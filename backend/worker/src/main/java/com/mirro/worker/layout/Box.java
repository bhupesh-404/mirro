package com.mirro.worker.layout;

/** An axis-aligned rectangle in world coordinates: top-left corner plus size. */
public record Box(double x, double y, double w, double h) {

    public double centerX() {
        return x + w / 2;
    }

    public double centerY() {
        return y + h / 2;
    }

    public Box movedBy(double dx, double dy) {
        return new Box(x + dx, y + dy, w, h);
    }
}
