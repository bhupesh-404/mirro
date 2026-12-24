package com.mirro.worker.feature.cluster;

import com.mirro.worker.ai.BoardText;
import com.mirro.worker.feature.Keywords;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;

/** Themes without an AI: notes that share a word belong together. */
final class OfflineCluster {

    static final int MAX_THEMES = 4;

    private OfflineCluster() {
    }

    /**
     * A theme per keyword shared by at least two still-unassigned notes, most widely shared first, at most
     * three of them; the remaining notes go to "Other". With fewer than two themes the notes are split in half.
     */
    static ClusterAnswer answer(List<BoardText> notes) {
        Map<String, Set<String>> keywordsByNote = notes.stream()
                .collect(Collectors.toMap(BoardText::id, note -> Keywords.of(note.text()), (first, second) -> first, LinkedHashMap::new));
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
            themes.add(new ClusterAnswer.Theme(ClusterJob.OTHER_THEME, List.copyOf(unassigned)));
        }
        return themes.size() >= 2 ? new ClusterAnswer(themes) : splitInHalf(List.copyOf(keywordsByNote.keySet()));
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
