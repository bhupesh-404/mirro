package com.mirro.worker.layout;

import java.util.ArrayList;
import java.util.List;

/**
 * The "Board summary" frame: a title band, the summary text sized to its length, then the action items as
 * sticky notes, three per row.
 */
public final class SummaryLayout {

    static final double FRAME_WIDTH = 720;
    static final double PADDING = 40;
    static final double TITLE_HEIGHT = 60;
    static final double NOTE_SIZE = 200;
    static final double NOTE_GAP = 20;
    static final int NOTES_PER_ROW = 3;
    /** A rough text measure: about 60 characters per line at the text object's default 18 px font. */
    static final int CHARS_PER_LINE = 60;
    static final double LINE_HEIGHT = 28;

    public record Result(Box frame, Box summary, List<Box> actionItems) {
    }

    private SummaryLayout() {
    }

    public static Result arrange(Point origin, String summary, int actionItemCount) {
        double contentLeft = origin.x() + PADDING;
        int lines = Math.max(1, (summary.length() + CHARS_PER_LINE - 1) / CHARS_PER_LINE);
        Box text = new Box(contentLeft, origin.y() + TITLE_HEIGHT, FRAME_WIDTH - 2 * PADDING, lines * LINE_HEIGHT);
        double notesTop = text.y() + text.h() + PADDING;
        List<Box> notes = new ArrayList<>();
        for (int i = 0; i < actionItemCount; i++) {
            double x = contentLeft + (i % NOTES_PER_ROW) * (NOTE_SIZE + NOTE_GAP);
            double y = notesTop + (i / NOTES_PER_ROW) * (NOTE_SIZE + NOTE_GAP);
            notes.add(new Box(x, y, NOTE_SIZE, NOTE_SIZE));
        }
        double contentBottom = notes.isEmpty() ? text.y() + text.h() : notes.getLast().y() + NOTE_SIZE;
        Box frame = new Box(origin.x(), origin.y(), FRAME_WIDTH, contentBottom + PADDING - origin.y());
        return new Result(frame, text, notes);
    }
}
