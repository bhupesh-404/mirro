package com.mirro.worker.feature.critique;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.ai.BoardText;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class OfflineCritiqueTest {

    @Test
    void critiquesUpToThreeObjectsWithText() {
        List<BoardText> items = Stream.of("1", "2", "3", "4").map(id -> note(id, "An idea number " + id)).toList();

        CritiqueAnswer answer = OfflineCritique.answer(items);

        assertThat(answer.comments()).extracting(CritiqueAnswer.ObjectComment::objectId).containsExactly("1", "2", "3");
    }

    private static BoardText note(String id, String text) {
        return new BoardText(id, "sticky", text);
    }
}
