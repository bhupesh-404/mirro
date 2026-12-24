package com.mirro.worker.feature.summary;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.ai.BoardText;
import java.util.List;
import org.junit.jupiter.api.Test;

class OfflineSummaryTest {

    @Test
    void summarizesByListingTheTextsAndTurnsStickyNotesIntoActionItems() {
        SummaryAnswer answer = OfflineSummary.answer(List.of(
                note("1", "Hire a designer"), new BoardText("2", "text", "Q3 goals"), note("3", "  ")));

        assertThat(answer.summary()).isEqualTo("The board has 2 items with text: Hire a designer; Q3 goals.");
        assertThat(answer.actionItems()).containsExactly("Follow up on: Hire a designer");
    }

    private static BoardText note(String id, String text) {
        return new BoardText(id, "sticky", text);
    }
}
