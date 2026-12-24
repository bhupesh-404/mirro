package com.mirro.worker.layout;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SummaryLayoutTest {

    private static final Point ORIGIN = new Point(1000, 200);

    @Test
    void theSummarySitsUnderTheTitleBandAndGrowsWithItsLength() {
        SummaryLayout.Result shortText = SummaryLayout.arrange(ORIGIN, "Short.", 0);
        SummaryLayout.Result longText = SummaryLayout.arrange(ORIGIN, "x".repeat(200), 0);

        assertThat(shortText.summary().x()).isEqualTo(1040);
        assertThat(shortText.summary().y()).isEqualTo(260);
        assertThat(shortText.summary().h()).isEqualTo(SummaryLayout.LINE_HEIGHT);
        assertThat(longText.summary().h()).isEqualTo(4 * SummaryLayout.LINE_HEIGHT);
    }

    @Test
    void actionItemsAreStickyNotesThreePerRow() {
        SummaryLayout.Result result = SummaryLayout.arrange(ORIGIN, "Summary", 4);

        assertThat(result.actionItems()).hasSize(4);
        assertThat(result.actionItems().get(1).x() - result.actionItems().get(0).x()).isEqualTo(220);
        assertThat(result.actionItems().get(3).x()).isEqualTo(result.actionItems().get(0).x());
        assertThat(result.actionItems().get(3).y()).isEqualTo(result.actionItems().get(0).y() + 220);
        assertThat(result.actionItems().getFirst().y()).isGreaterThan(result.summary().y() + result.summary().h());
    }

    @Test
    void theFrameWrapsEverything() {
        SummaryLayout.Result result = SummaryLayout.arrange(ORIGIN, "Summary", 5);

        Box frame = result.frame();
        assertThat(frame.x()).isEqualTo(ORIGIN.x());
        assertThat(frame.y()).isEqualTo(ORIGIN.y());
        Box lastNote = result.actionItems().getLast();
        assertThat(lastNote.x() + lastNote.w()).isLessThanOrEqualTo(frame.x() + frame.w());
        assertThat(frame.y() + frame.h()).isEqualTo(lastNote.y() + lastNote.h() + SummaryLayout.PADDING);
    }

    @Test
    void withoutActionItemsTheFrameEndsBelowTheText() {
        SummaryLayout.Result result = SummaryLayout.arrange(ORIGIN, "Summary", 0);

        assertThat(result.actionItems()).isEmpty();
        assertThat(result.frame().y() + result.frame().h()).isEqualTo(result.summary().y() + result.summary().h() + SummaryLayout.PADDING);
    }
}
