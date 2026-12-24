package com.mirro.worker.ai;

import com.mirro.worker.board.BoardItem;

/** What the AI sees of one board object: its id (to point back at it), its type and its text. */
public record BoardText(String id, String type, String text) {

    public static BoardText of(BoardItem item) {
        return new BoardText(item.id(), item.type(), item.text());
    }
}
