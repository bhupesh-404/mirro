package com.mirro.worker.ai.stub;

import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.ai.ClusterAnswer;
import com.mirro.worker.ai.CritiqueAnswer;
import com.mirro.worker.ai.DiagramAnswer;
import com.mirro.worker.ai.SummaryAnswer;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import reactor.core.publisher.Mono;

/**
 * Deterministic stand-in for Claude: no network, same input gives the same answer. Used when no API key is
 * configured, in tests, and by the graders' environment. Simple word statistics, not language understanding.
 */
public class StubAiProvider implements AiProvider {

    static final int MAX_THEMES = 4;
    static final String OTHER_THEME = "Other";
    private static final int MIN_KEYWORD_LENGTH = 4;
    private static final int MAX_DIAGRAM_NODES = 5;
    private static final int MAX_SUMMARY_ITEMS = 8;
    private static final int MAX_ACTION_ITEMS = 3;
    private static final int MAX_CRITIQUE_COMMENTS = 3;
    private static final int SHORT_TEXT_LENGTH = 12;
    private static final Set<String> STOP_WORDS = Set.of(
            "about", "also", "and", "architecture", "build", "could", "diagram", "draw", "each", "from", "have",
            "into", "just", "make", "more", "need", "please", "should", "show", "some", "than", "that", "the",
            "their", "them", "then", "there", "they", "this", "using", "very", "what", "when", "will", "with", "would");

    @Override
    public Mono<ClusterAnswer> clusterNotes(List<BoardText> notes) {
        return Mono.fromSupplier(() -> cluster(notes));
    }

    @Override
    public Mono<DiagramAnswer> draftDiagram(String prompt) {
        return Mono.fromSupplier(() -> diagram(prompt));
    }

    @Override
    public Mono<SummaryAnswer> summarizeBoard(List<BoardText> items) {
        return Mono.fromSupplier(() -> summary(items));
    }

    @Override
    public Mono<CritiqueAnswer> critiqueBoard(List<BoardText> items) {
        return Mono.fromSupplier(() -> critique(items));
    }

    /**
     * A theme per keyword shared by at least two still-unassigned notes, most widely shared first, at most
     * three of them; the remaining notes go to "Other". With fewer than two themes the notes are split in half.
     */
    static ClusterAnswer cluster(List<BoardText> notes) {
        Map<String, Set<String>> keywordsByNote = notes.stream()
                .collect(Collectors.toMap(BoardText::id, note -> keywords(note.text()), (first, second) -> first, LinkedHashMap::new));
        Set<String> unassigned = new LinkedHashSet<>(keywordsByNote.keySet());
        List<ClusterAnswer.Theme> themes = new ArrayList<>();
        for (String keyword : keywordsBySharing(keywordsByNote.values())) {
            if (themes.size() == MAX_THEMES - 1) {
                break;
            }
            List<String> members = unassigned.stream().filter(id -> keywordsByNote.get(id).contains(keyword)).toList();
            if (members.size() >= 2) {
                themes.add(new ClusterAnswer.Theme(StringUtils.capitalize(keyword), members));
                members.forEach(unassigned::remove);
            }
        }
        if (!unassigned.isEmpty()) {
            themes.add(new ClusterAnswer.Theme(OTHER_THEME, List.copyOf(unassigned)));
        }
        return themes.size() >= 2 ? new ClusterAnswer(themes) : splitInHalf(List.copyOf(keywordsByNote.keySet()));
    }

    /** A chain of the prompt's first few content words, left to right. */
    static DiagramAnswer diagram(String prompt) {
        List<String> words = new ArrayList<>(keywords(prompt));
        List<String> labels = words.size() >= 2
                ? words.subList(0, Math.min(words.size(), MAX_DIAGRAM_NODES)).stream().map(StringUtils::capitalize).toList()
                : List.of("Start", "End");
        List<DiagramAnswer.Node> nodes = new ArrayList<>();
        List<DiagramAnswer.Edge> edges = new ArrayList<>();
        for (int i = 0; i < labels.size(); i++) {
            nodes.add(new DiagramAnswer.Node("n" + (i + 1), labels.get(i), i == 0 ? "ellipse" : "rect"));
            if (i > 0) {
                edges.add(new DiagramAnswer.Edge("n" + i, "n" + (i + 1), ""));
            }
        }
        return new DiagramAnswer(StringUtils.abbreviate(StringUtils.capitalize(prompt.trim()), 60), nodes, edges);
    }

    static SummaryAnswer summary(List<BoardText> items) {
        List<String> texts = items.stream().map(BoardText::text).filter(StringUtils::isNotBlank).map(String::trim).toList();
        String listed = texts.stream().limit(MAX_SUMMARY_ITEMS).map(text -> StringUtils.abbreviate(text, 60))
                .collect(Collectors.joining("; "));
        String summary = "The board has " + texts.size() + " items with text: " + listed + ".";
        List<String> actionItems = items.stream()
                .filter(item -> "sticky".equals(item.type()) && StringUtils.isNotBlank(item.text()))
                .limit(MAX_ACTION_ITEMS)
                .map(item -> "Follow up on: " + StringUtils.abbreviate(item.text().trim(), 60))
                .toList();
        return new SummaryAnswer(summary, actionItems);
    }

    static CritiqueAnswer critique(List<BoardText> items) {
        List<CritiqueAnswer.ObjectComment> comments = items.stream()
                .filter(item -> StringUtils.isNotBlank(item.text()))
                .limit(MAX_CRITIQUE_COMMENTS)
                .map(item -> new CritiqueAnswer.ObjectComment(item.id(), critiqueOf(item.text().trim())))
                .toList();
        return new CritiqueAnswer(comments);
    }

    private static String critiqueOf(String text) {
        return text.length() < SHORT_TEXT_LENGTH
                ? "Could you add a little more detail here, so everyone reads it the same way?"
                : "Who owns this, and what is the next step?";
    }

    /** Lower-case words of four or more letters that carry meaning, in order of appearance. */
    static Set<String> keywords(String text) {
        return Arrays.stream(StringUtils.defaultString(text).toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
                .filter(word -> word.length() >= MIN_KEYWORD_LENGTH && !STOP_WORDS.contains(word))
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    /** Keywords that appear in at least two notes, most common first, ties alphabetically. */
    private static List<String> keywordsBySharing(Iterable<Set<String>> keywordSets) {
        Map<String, Long> noteCounts = new LinkedHashMap<>();
        keywordSets.forEach(keywords -> keywords.forEach(word -> noteCounts.merge(word, 1L, Long::sum)));
        return noteCounts.entrySet().stream()
                .filter(entry -> entry.getValue() >= 2)
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .map(Map.Entry::getKey)
                .toList();
    }

    private static ClusterAnswer splitInHalf(List<String> noteIds) {
        int middle = (noteIds.size() + 1) / 2;
        return new ClusterAnswer(List.of(
                new ClusterAnswer.Theme("Theme 1", noteIds.subList(0, middle)),
                new ClusterAnswer.Theme("Theme 2", noteIds.subList(middle, noteIds.size()))));
    }
}
