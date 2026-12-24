package com.mirro.worker.ai.stub;

import com.mirro.worker.ai.BoardText;
import com.mirro.worker.ai.ClusterAnswer;
import com.mirro.worker.ai.CritiqueAnswer;
import com.mirro.worker.ai.DiagramAnswer;
import com.mirro.worker.ai.SummaryAnswer;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import reactor.test.StepVerifier;

class StubAiProviderTest {

    private final StubAiProvider stub = new StubAiProvider();

    @Test
    void clustersNotesBySharedKeywords() {
        List<BoardText> notes = List.of(
                note("1", "Improve onboarding emails"),
                note("2", "Onboarding checklist for new hires"),
                note("3", "Pricing page is confusing"),
                note("4", "Test annual pricing discount"),
                note("5", "Coffee machine"));

        ClusterAnswer answer = StubAiProvider.cluster(notes);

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

        ClusterAnswer answer = StubAiProvider.cluster(notes);

        assertThat(answer.themes()).hasSizeLessThanOrEqualTo(StubAiProvider.MAX_THEMES);
        assertThat(answer.themes().stream().flatMap(theme -> theme.noteIds().stream()))
                .containsExactlyInAnyOrder("1", "2", "3", "4", "5", "6", "7", "8", "9");
    }

    @Test
    void notesWithNothingInCommonAreSplitIntoTwoThemes() {
        ClusterAnswer answer = StubAiProvider.cluster(List.of(note("1", "apples"), note("2", "rockets"), note("3", "violins")));

        assertThat(answer.themes()).hasSize(2);
        assertThat(answer.themes().get(0).noteIds()).containsExactly("1", "2");
        assertThat(answer.themes().get(1).noteIds()).containsExactly("3");
    }

    @Test
    void theSameInputGivesTheSameAnswer() {
        List<BoardText> notes = List.of(note("1", "ship faster releases"), note("2", "faster reviews"), note("3", "releases notes"));

        assertThat(StubAiProvider.cluster(notes)).isEqualTo(StubAiProvider.cluster(notes));
    }

    @Test
    void drawsAChainOfThePromptsContentWords() {
        DiagramAnswer answer = StubAiProvider.diagram("Draw the architecture of a URL shortener with cache and database");

        assertThat(answer.nodes()).extracting(DiagramAnswer.Node::label)
                .containsExactly("Shortener", "Cache", "Database");
        assertThat(answer.nodes().getFirst().shape()).isEqualTo("ellipse");
        assertThat(answer.edges()).extracting(edge -> edge.from() + ">" + edge.to()).containsExactly("n1>n2", "n2>n3");
        assertThat(answer.title()).startsWith("Draw the architecture");
    }

    @Test
    void aPromptWithoutContentWordsStillGivesTwoNodes() {
        assertThat(StubAiProvider.diagram("do it").nodes()).extracting(DiagramAnswer.Node::label).containsExactly("Start", "End");
    }

    @Test
    void summarizesByListingTheTextsAndTurnsStickyNotesIntoActionItems() {
        SummaryAnswer answer = StubAiProvider.summary(List.of(
                note("1", "Hire a designer"), new BoardText("2", "text", "Q3 goals"), note("3", "  ")));

        assertThat(answer.summary()).isEqualTo("The board has 2 items with text: Hire a designer; Q3 goals.");
        assertThat(answer.actionItems()).containsExactly("Follow up on: Hire a designer");
    }

    @Test
    void critiquesUpToThreeObjectsWithText() {
        List<BoardText> items = Stream.of("1", "2", "3", "4").map(id -> note(id, "An idea number " + id)).toList();

        CritiqueAnswer answer = StubAiProvider.critique(items);

        assertThat(answer.comments()).extracting(CritiqueAnswer.ObjectComment::objectId).containsExactly("1", "2", "3");
    }

    @Test
    void answersWithoutTouchingTheNetwork() {
        StepVerifier.create(stub.clusterNotes(List.of(note("1", "same words"), note("2", "same words"), note("3", "different"))))
                .assertNext(answer -> assertThat(answer.themes().getFirst().noteIds()).containsExactly("1", "2"))
                .verifyComplete();
    }

    private static BoardText note(String id, String text) {
        return new BoardText(id, "sticky", text);
    }
}
