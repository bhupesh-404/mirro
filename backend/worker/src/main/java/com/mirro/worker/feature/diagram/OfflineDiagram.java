package com.mirro.worker.feature.diagram;

import com.mirro.worker.feature.Keywords;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/** A diagram without an AI: a chain of the prompt's first few content words, left to right. */
final class OfflineDiagram {

    private static final int MAX_NODES = 5;

    private OfflineDiagram() {
    }

    static DiagramAnswer answer(String prompt) {
        List<String> words = new ArrayList<>(Keywords.of(prompt));
        List<String> labels = words.size() >= 2
                ? words.subList(0, Math.min(words.size(), MAX_NODES)).stream().map(StringUtils::capitalize).toList()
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
}
