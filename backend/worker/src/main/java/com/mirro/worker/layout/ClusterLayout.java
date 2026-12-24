package com.mirro.worker.layout;

import com.mirro.worker.board.BoardItem;
import java.util.ArrayList;
import java.util.List;

/**
 * Places one frame per theme in a near-square grid of frames, starting at the given origin, and arranges each
 * theme's notes in a near-square grid inside its frame, below the title band. Notes keep their size.
 */
public final class ClusterLayout {

    static final double PADDING = 40;
    static final double TITLE_HEIGHT = 60;
    static final double NOTE_GAP = 20;
    static final double FRAME_GAP = 80;

    public record Group(String label, List<BoardItem> notes) {
    }

    public record Placement(String noteId, double x, double y) {

        public Placement movedBy(double dx, double dy) {
            return new Placement(noteId, x + dx, y + dy);
        }
    }

    public record Frame(String label, Box box, List<Placement> notes) {

        public Frame movedBy(double dx, double dy) {
            return new Frame(label, box.movedBy(dx, dy), notes.stream().map(note -> note.movedBy(dx, dy)).toList());
        }
    }

    /**
     * The same frames moved as one block to the free spot nearest where they are now, so they never land on
     * top of {@code obstacles} (the rest of the board).
     */
    public static List<Frame> clearOf(List<Frame> frames, List<BoardItem> obstacles) {
        if (frames.isEmpty()) {
            return frames;
        }
        double left = frames.stream().mapToDouble(frame -> frame.box().x()).min().orElseThrow();
        double top = frames.stream().mapToDouble(frame -> frame.box().y()).min().orElseThrow();
        double right = frames.stream().mapToDouble(frame -> frame.box().x() + frame.box().w()).max().orElseThrow();
        double bottom = frames.stream().mapToDouble(frame -> frame.box().y() + frame.box().h()).max().orElseThrow();
        Point spot = BoardBounds.freeSpot(new Point(left, top), right - left, bottom - top, obstacles);
        double dx = spot.x() - left;
        double dy = spot.y() - top;
        return frames.stream().map(frame -> frame.movedBy(dx, dy)).toList();
    }

    private ClusterLayout() {
    }

    public static List<Frame> arrange(List<Group> groups, Point origin) {
        int columns = columnsFor(groups.size());
        List<Frame> frames = new ArrayList<>();
        double rowTop = origin.y();
        for (int rowStart = 0; rowStart < groups.size(); rowStart += columns) {
            double left = origin.x();
            double rowHeight = 0;
            for (Group group : groups.subList(rowStart, Math.min(rowStart + columns, groups.size()))) {
                Frame frame = frameAt(group, left, rowTop);
                frames.add(frame);
                left += frame.box().w() + FRAME_GAP;
                rowHeight = Math.max(rowHeight, frame.box().h());
            }
            rowTop += rowHeight + FRAME_GAP;
        }
        return frames;
    }

    static Frame frameAt(Group group, double left, double top) {
        List<BoardItem> notes = group.notes();
        int columns = columnsFor(notes.size());
        int rows = (notes.size() + columns - 1) / columns;
        double cellWidth = notes.stream().mapToDouble(BoardItem::width).max().orElse(0);
        double cellHeight = notes.stream().mapToDouble(BoardItem::height).max().orElse(0);
        List<Placement> placements = new ArrayList<>();
        for (int i = 0; i < notes.size(); i++) {
            double x = left + PADDING + (i % columns) * (cellWidth + NOTE_GAP);
            double y = top + TITLE_HEIGHT + (i / columns) * (cellHeight + NOTE_GAP);
            placements.add(new Placement(notes.get(i).id(), x, y));
        }
        double width = 2 * PADDING + columns * cellWidth + (columns - 1) * NOTE_GAP;
        double height = TITLE_HEIGHT + rows * cellHeight + (rows - 1) * NOTE_GAP + PADDING;
        return new Frame(group.label(), new Box(left, top, width, height), placements);
    }

    /** Columns of a near-square grid: 1 item -> 1, 2..4 -> 2, 5..9 -> 3. */
    static int columnsFor(int count) {
        return Math.max(1, (int) Math.ceil(Math.sqrt(count)));
    }
}
