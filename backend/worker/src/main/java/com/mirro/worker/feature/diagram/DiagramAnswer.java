package com.mirro.worker.feature.diagram;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;

/** Structured output for text-to-diagram: a graph only. Positions are computed by {@code DiagramLayout}, not the AI. */
public record DiagramAnswer(
        @JsonPropertyDescription("Name of the diagram, a few words")
        String title,
        @JsonPropertyDescription("3 to 10 boxes of the diagram")
        List<Node> nodes,
        @JsonPropertyDescription("Directed arrows of the main flow, at most one between any two nodes")
        List<Edge> edges) {

    /** A field the AI left out reads as empty, so no job has to guard against null. */
    public DiagramAnswer {
        title = title == null ? "" : title;
        nodes = nodes == null ? List.of() : nodes;
        edges = edges == null ? List.of() : edges;
    }

    public record Node(
            @JsonPropertyDescription("Short unique id such as n1")
            String id,
            @JsonPropertyDescription("Text shown in the box, at most 5 words")
            String label,
            @JsonPropertyDescription("\"rect\" for components and steps, \"ellipse\" for actors, data stores, start and end")
            String shape) {
    }

    public record Edge(
            @JsonPropertyDescription("Id of the node the arrow starts at")
            String from,
            @JsonPropertyDescription("Id of the node the arrow points to")
            String to,
            @JsonPropertyDescription("1 to 3 words on the arrow, or an empty string")
            String label) {
    }
}
