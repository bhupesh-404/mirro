package com.mirro.worker.layout;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A small layered ("Sugiyama-style") layout for a directed graph, top to bottom:
 * <ol>
 *   <li>Ignore the edges that close a cycle, found by depth-first search, so the rest is acyclic.</li>
 *   <li>Longest-path layering: a node sits one layer below its lowest predecessor. A source goes right above
 *       its highest successor, so a helper that only feeds a node far down does not draw an arrow across the
 *       whole diagram.</li>
 *   <li>Barycentre ordering: within a layer, nodes are sorted by the average position of their predecessors,
 *       which keeps edges short and reduces crossings. Layer 0 keeps the input order.</li>
 *   <li>{@link SlotSearch} then shifts nodes sideways until arrows and their labels stay clear of the boxes.</li>
 * </ol>
 * Positions are relative to (0, 0); the caller moves them to their place on the board.
 */
public final class DiagramLayout {

    static final double NODE_WIDTH = 180;
    static final double NODE_HEIGHT = 80;
    static final double NODE_GAP = 60;
    static final double LAYER_GAP = 120;
    /** The web client draws a label at the middle of its arrow, this high and about this wide per character. */
    static final double LABEL_HEIGHT = 28;
    private static final double LABEL_CHARACTER_WIDTH = 7.5;
    private static final double LABEL_PADDING = 12;

    public record Edge(String from, String to, String label) {
    }

    public record Result(Map<String, Box> nodes, double width, double height) {
    }

    private DiagramLayout() {
    }

    /** Every edge must connect two of {@code nodeIds}. */
    public static Result layout(List<String> nodeIds, List<Edge> edges) {
        Map<String, List<String>> predecessors = acyclicPredecessors(nodeIds, edges);
        Map<String, Integer> layerOf = new HashMap<>();
        nodeIds.forEach(id -> layer(id, predecessors, layerOf));
        pullSourcesDown(nodeIds, predecessors, layerOf);
        return place(orderLayers(nodeIds, layerOf, predecessors), edges);
    }

    /** How wide an arrow's label is drawn; 0 without a label. */
    static double labelWidth(String label) {
        return label == null || label.isBlank() ? 0 : label.length() * LABEL_CHARACTER_WIDTH + LABEL_PADDING;
    }

    /** Moves each node without predecessors to the layer right above its highest successor. */
    private static void pullSourcesDown(List<String> nodeIds, Map<String, List<String>> predecessors, Map<String, Integer> layerOf) {
        for (String source : nodeIds) {
            if (predecessors.get(source).isEmpty()) {
                nodeIds.stream()
                        .filter(id -> predecessors.get(id).contains(source))
                        .mapToInt(layerOf::get)
                        .min()
                        .ifPresent(highestSuccessor -> layerOf.put(source, highestSuccessor - 1));
            }
        }
    }

    /** Predecessors of each node along the edges that remain after dropping the cycle-closing ones. */
    static Map<String, List<String>> acyclicPredecessors(List<String> nodeIds, List<Edge> edges) {
        Map<String, List<String>> successors = new HashMap<>();
        Map<String, List<String>> predecessors = new LinkedHashMap<>();
        for (String id : nodeIds) {
            successors.put(id, new ArrayList<>());
            predecessors.put(id, new ArrayList<>());
        }
        edges.forEach(edge -> successors.get(edge.from()).add(edge.to()));
        Set<String> finished = new HashSet<>();
        for (String id : nodeIds) {
            visit(id, successors, predecessors, new HashSet<>(), finished);
        }
        return predecessors;
    }

    private static void visit(String node, Map<String, List<String>> successors, Map<String, List<String>> predecessors,
                              Set<String> onPath, Set<String> finished) {
        if (finished.contains(node)) {
            return;
        }
        onPath.add(node);
        for (String next : successors.get(node)) {
            // An edge back to a node on the current path closes a cycle: leave it out of the layering.
            if (!onPath.contains(next)) {
                predecessors.get(next).add(node);
                visit(next, successors, predecessors, onPath, finished);
            }
        }
        onPath.remove(node);
        finished.add(node);
    }

    private static int layer(String node, Map<String, List<String>> predecessors, Map<String, Integer> layerOf) {
        Integer known = layerOf.get(node);
        if (known != null) {
            return known;
        }
        int layer = predecessors.get(node).stream()
                .mapToInt(predecessor -> layer(predecessor, predecessors, layerOf) + 1)
                .max()
                .orElse(0);
        layerOf.put(node, layer);
        return layer;
    }

    static List<List<String>> orderLayers(List<String> nodeIds, Map<String, Integer> layerOf,
                                          Map<String, List<String>> predecessors) {
        int layerCount = nodeIds.stream().mapToInt(layerOf::get).max().orElse(-1) + 1;
        List<List<String>> layers = new ArrayList<>();
        for (int i = 0; i < layerCount; i++) {
            layers.add(new ArrayList<>());
        }
        nodeIds.forEach(id -> layers.get(layerOf.get(id)).add(id));
        Map<String, Integer> positionOf = new HashMap<>();
        for (List<String> layer : layers) {
            layer.sort(Comparator.comparingDouble(id -> barycentre(predecessors.get(id), positionOf)));
            for (int i = 0; i < layer.size(); i++) {
                positionOf.put(layer.get(i), i);
            }
        }
        return layers;
    }

    /** Average position of the predecessors; 0 for a node without any (all of layer 0, so its order is kept). */
    private static double barycentre(List<String> predecessors, Map<String, Integer> positionOf) {
        return predecessors.stream().mapToInt(positionOf::get).average().orElse(0);
    }

    /** Rows from top to bottom; {@link SlotSearch} decides where in its row each node goes. */
    private static Result place(List<List<String>> layers, List<Edge> edges) {
        Map<String, Double> lefts = SlotSearch.arrange(layers, edges);
        double leftmost = lefts.values().stream().mapToDouble(Double::doubleValue).min().orElse(0);
        double rightmost = lefts.values().stream().mapToDouble(left -> left + NODE_WIDTH).max().orElse(leftmost);
        Map<String, Box> boxes = new LinkedHashMap<>();
        for (int layer = 0; layer < layers.size(); layer++) {
            double top = layer * (NODE_HEIGHT + LAYER_GAP);
            layers.get(layer).forEach(id -> boxes.put(id, new Box(lefts.get(id) - leftmost, top, NODE_WIDTH, NODE_HEIGHT)));
        }
        double height = layers.isEmpty() ? 0 : layers.size() * NODE_HEIGHT + (layers.size() - 1) * LAYER_GAP;
        return new Result(boxes, rightmost - leftmost, height);
    }
}
