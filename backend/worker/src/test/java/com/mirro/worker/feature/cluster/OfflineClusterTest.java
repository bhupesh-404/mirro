package com.mirro.worker.feature.cluster;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.ai.BoardText;
import java.util.List;
import org.junit.jupiter.api.Test;

class OfflineClusterTest {

    @Test
    void clustersNotesBySharedKeywords() {
        List<BoardText> notes = List.of(
                note("1", "Improve onboarding emails"),
                note("2", "Onboarding checklist for new hires"),
                note("3", "Pricing page is confusing"),
                note("4", "Test annual pricing discount"),
                note("5", "Coffee machine"));

        ClusterAnswer answer = OfflineCluster.answer(notes);

        assertThat(answer.themes()).extracting(ClusterAnswer.Theme::label).containsExactly("Onboarding", "Pricing", "Other");
        assertThat(answer.themes().get(0).noteIds()).containsExactly("1", "2");
        assertThat(answer.themes().get(1).noteIds()).containsExactly("3", "4");
        assertThat(answer.themes().get(2).noteIds()).containsExactly("5");
    }

    @Test
    void neverMakesMoreThanFourThemesAndPlacesEveryNoteOnce() {
        List<BoardText> notes = List.of(
                note("1", "alpha bravo"), note("2", "alpha bravo"), note("3", "charlie delta"), note("4", "charlie delta"),
                note("5", "echoes foxtrot"), note("6", "echoes foxtrot"), note("7", "golfs hotel"), note("8", "golfs hotel"),
                note("9", "india"));

        ClusterAnswer answer = OfflineCluster.answer(notes);

        assertThat(answer.themes()).hasSizeLessThanOrEqualTo(OfflineCluster.MAX_THEMES);
        assertThat(answer.themes().stream().flatMap(theme -> theme.noteIds().stream()))
                .containsExactlyInAnyOrder("1", "2", "3", "4", "5", "6", "7", "8", "9");
    }

    @Test
    void notesWithNothingInCommonAreSplitIntoTwoThemes() {
        ClusterAnswer answer = OfflineCluster.answer(List.of(note("1", "apples"), note("2", "rockets"), note("3", "violins")));

        assertThat(answer.themes()).hasSize(2);
        assertThat(answer.themes().get(0).noteIds()).containsExactly("1", "2");
        assertThat(answer.themes().get(1).noteIds()).containsExactly("3");
    }

    @Test
    void theSameInputGivesTheSameAnswer() {
        List<BoardText> notes = List.of(note("1", "ship faster releases"), note("2", "faster reviews"), note("3", "releases notes"));

        assertThat(OfflineCluster.answer(notes)).isEqualTo(OfflineCluster.answer(notes));
    }

    private static BoardText note(String id, String text) {
        return new BoardText(id, "sticky", text);
    }
}
