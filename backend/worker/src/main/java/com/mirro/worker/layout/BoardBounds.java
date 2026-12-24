package com.mirro.worker.layout;

import com.mirro.worker.board.BoardItem;
import java.util.List;

/** Where existing content is, so new content can go next to it instead of on top of it. */
public final class BoardBounds {

    static final double GAP = 200;
    static final double STEP = 100;
    static final double MARGIN = 40;
    static final int MAX_RINGS = 30;

    private BoardBounds() {
    }

    /**
     * The spot nearest {@code preferred} where a {@code w} x {@code h} area overlaps none of the {@code obstacles}
     * (keeping {@link #MARGIN} clear around it). Candidates lie on square rings {@link #STEP} apart around the
     * preferred spot; if none of the first {@link #MAX_RINGS} rings has room, the area goes right of everything.
     */
    public static Point freeSpot(Point preferred, double w, double h, List<BoardItem> obstacles) {
        for (int ring = 0; ring <= MAX_RINGS; ring++) {
            Point best = null;
            double bestDistance = Double.MAX_VALUE;
            for (int dx = -ring; dx <= ring; dx++) {
                for (int dy = -ring; dy <= ring; dy++) {
                    double distance = (double) dx * dx + (double) dy * dy;
                    Point candidate = new Point(preferred.x() + dx * STEP, preferred.y() + dy * STEP);
                    if (Math.max(Math.abs(dx), Math.abs(dy)) == ring && distance < bestDistance
                            && isFree(candidate, w, h, obstacles)) {
                        best = candidate;
                        bestDistance = distance;
                    }
                }
            }
            if (best != null) {
                return best;
            }
        }
        return rightOf(obstacles);
    }

    private static boolean isFree(Point at, double w, double h, List<BoardItem> obstacles) {
        double left = at.x() - MARGIN;
        double top = at.y() - MARGIN;
        double right = at.x() + w + MARGIN;
        double bottom = at.y() + h + MARGIN;
        return obstacles.stream().noneMatch(item -> item.left() < right && item.right() > left
                && item.top() < bottom && item.top() + item.height() > top);
    }

    /** {@link #GAP} to the right of everything on the board, top-aligned with it; the origin on an empty board. */
    public static Point rightOf(List<BoardItem> items) {
        if (items.isEmpty()) {
            return new Point(0, 0);
        }
        double right = items.stream().mapToDouble(BoardItem::right).max().orElseThrow();
        return new Point(right + GAP, topLeft(items).y());
    }

    /** Top-left corner of the area the items cover. */
    public static Point topLeft(List<BoardItem> items) {
        double left = items.stream().mapToDouble(BoardItem::left).min().orElse(0);
        double top = items.stream().mapToDouble(BoardItem::top).min().orElse(0);
        return new Point(left, top);
    }
}
