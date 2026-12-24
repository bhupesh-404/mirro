package com.mirro.worker.layout;

import java.awt.geom.Line2D;
import java.awt.geom.Rectangle2D;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Chooses the horizontal position of every node of a layered diagram so that it can be read: arrows are
 * straight lines between node centres, so whether they cut through other boxes depends only on where the boxes are.
 * <p>
 * Every row is divided into slots half a column wide. Starting from the barycentre order, nodes are moved to
 * another slot, or swapped within their row, as long as that lowers {@link #cost()}. A few restarts from a
 * slightly shuffled best arrangement get past dead ends; the seed is fixed, so the same diagram always looks
 * the same.
 */
final class SlotSearch {

    static final double SLOT_WIDTH = (DiagramLayout.NODE_WIDTH + DiagramLayout.NODE_GAP) / 2;

    private static final double LINE_THROUGH_NODE = 1_000;
    private static final double LABEL_ON_NODE = 600;
    private static final double LABEL_ON_LABEL = 400;
    private static final double LINES_CROSS = 100;
    private static final double LINE_ON_LABEL = 40;
    private static final double LINE_SLANT = 4;
    private static final double TOTAL_WIDTH = 1;

    private static final double CLEARANCE = 10;
    /** Free slots allowed on each side of the widest row: room for a long arrow to go around. */
    private static final int SIDE_SLOTS = 3;
    private static final int RESTARTS = 12;
    private static final long SEED = 7;

    private final List<List<Integer>> rows = new ArrayList<>();
    private final Map<String, Integer> indexOf = new HashMap<>();
    private final int[] rowOf;
    private final int[] slot;
    private final int[][] edges;
    private final double[] labelWidth;
    private final int lastSlot;

    private SlotSearch(List<List<String>> layers, List<DiagramLayout.Edge> edges) {
        int widest = layers.stream().mapToInt(List::size).max().orElse(0);
        this.lastSlot = 2 * (widest - 1) + 2 * SIDE_SLOTS;
        int nodeCount = layers.stream().mapToInt(List::size).sum();
        this.rowOf = new int[nodeCount];
        this.slot = new int[nodeCount];
        for (int row = 0; row < layers.size(); row++) {
            List<Integer> members = new ArrayList<>();
            int first = SIDE_SLOTS + widest - layers.get(row).size();
            for (String id : layers.get(row)) {
                int node = indexOf.size();
                indexOf.put(id, node);
                rowOf[node] = row;
                slot[node] = first + 2 * members.size();
                members.add(node);
            }
            rows.add(members);
        }
        this.edges = edges.stream().map(edge -> new int[] {indexOf.get(edge.from()), indexOf.get(edge.to())}).toArray(int[][]::new);
        this.labelWidth = edges.stream().mapToDouble(edge -> DiagramLayout.labelWidth(edge.label())).toArray();
    }

    /** Left edge of every node, relative to an arbitrary origin. */
    static Map<String, Double> arrange(List<List<String>> layers, List<DiagramLayout.Edge> edges) {
        SlotSearch search = new SlotSearch(layers, edges);
        search.run();
        Map<String, Double> left = new HashMap<>();
        search.indexOf.forEach((id, node) -> left.put(id, search.slot[node] * SLOT_WIDTH));
        return left;
    }

    private void run() {
        double best = improve();
        int[] bestSlots = slot.clone();
        Random random = new Random(SEED);
        for (int restart = 0; restart < RESTARTS && slot.length > 2; restart++) {
            shuffleAFewNodes(random);
            double cost = improve();
            if (cost < best) {
                best = cost;
                bestSlots = slot.clone();
            }
            System.arraycopy(bestSlots, 0, slot, 0, slot.length);
        }
    }

    /** Moves and swaps nodes until nothing lowers the cost any more; returns the cost reached. */
    private double improve() {
        double cost = cost();
        boolean improved = true;
        while (improved) {
            improved = false;
            for (int node = 0; node < slot.length; node++) {
                double moved = Math.min(bestMove(node, cost), bestSwap(node, cost));
                if (moved < cost) {
                    cost = moved;
                    improved = true;
                }
            }
        }
        return cost;
    }

    private double bestMove(int node, double cost) {
        int best = slot[node];
        for (int candidate = 0; candidate <= lastSlot; candidate++) {
            if (isFree(node, candidate)) {
                int before = slot[node];
                slot[node] = candidate;
                double moved = cost();
                if (moved < cost) {
                    cost = moved;
                    best = candidate;
                }
                slot[node] = before;
            }
        }
        slot[node] = best;
        return cost;
    }

    private double bestSwap(int node, double cost) {
        for (int other : rows.get(rowOf[node])) {
            if (other > node) {
                swap(node, other);
                double swapped = cost();
                if (swapped < cost) {
                    cost = swapped;
                } else {
                    swap(node, other);
                }
            }
        }
        return cost;
    }

    private void swap(int a, int b) {
        int slotOfA = slot[a];
        slot[a] = slot[b];
        slot[b] = slotOfA;
    }

    private void shuffleAFewNodes(Random random) {
        for (int i = 0; i < Math.max(2, slot.length / 3); i++) {
            int node = random.nextInt(slot.length);
            int candidate = random.nextInt(lastSlot + 1);
            if (isFree(node, candidate)) {
                slot[node] = candidate;
            }
        }
    }

    /** Neighbours in a row need a full column, two slots, between them. */
    private boolean isFree(int node, int candidate) {
        return rows.get(rowOf[node]).stream().allMatch(other -> other == node || Math.abs(slot[other] - candidate) >= 2);
    }

    /** What makes a diagram hard to read, worst first; straight, short arrows and a narrow diagram break ties. */
    private double cost() {
        double cost = 0;
        Line2D.Double[] lines = new Line2D.Double[edges.length];
        Rectangle2D.Double[] labels = new Rectangle2D.Double[edges.length];
        for (int e = 0; e < edges.length; e++) {
            lines[e] = new Line2D.Double(centreX(edges[e][0]), centreY(edges[e][0]), centreX(edges[e][1]), centreY(edges[e][1]));
            labels[e] = labelWidth[e] == 0 ? null : new Rectangle2D.Double(
                    (lines[e].x1 + lines[e].x2 - labelWidth[e]) / 2, (lines[e].y1 + lines[e].y2 - DiagramLayout.LABEL_HEIGHT) / 2,
                    labelWidth[e], DiagramLayout.LABEL_HEIGHT);
            cost += LINE_SLANT * Math.abs(lines[e].x2 - lines[e].x1) / SLOT_WIDTH;
        }
        int leftmost = Integer.MAX_VALUE;
        int rightmost = Integer.MIN_VALUE;
        for (int node = 0; node < slot.length; node++) {
            leftmost = Math.min(leftmost, slot[node]);
            rightmost = Math.max(rightmost, slot[node]);
            Rectangle2D.Double box = new Rectangle2D.Double(slot[node] * SLOT_WIDTH - CLEARANCE, top(node) - CLEARANCE,
                    DiagramLayout.NODE_WIDTH + 2 * CLEARANCE, DiagramLayout.NODE_HEIGHT + 2 * CLEARANCE);
            for (int e = 0; e < edges.length; e++) {
                if (edges[e][0] != node && edges[e][1] != node && box.intersectsLine(lines[e])) {
                    cost += LINE_THROUGH_NODE;
                }
                if (labels[e] != null && box.intersects(labels[e])) {
                    cost += LABEL_ON_NODE;
                }
            }
        }
        for (int a = 0; a < edges.length; a++) {
            for (int b = a + 1; b < edges.length; b++) {
                cost += pairCost(a, b, lines, labels);
            }
        }
        return slot.length == 0 ? cost : cost + TOTAL_WIDTH * (rightmost - leftmost);
    }

    private double pairCost(int a, int b, Line2D.Double[] lines, Rectangle2D.Double[] labels) {
        double cost = 0;
        boolean shareANode = edges[a][0] == edges[b][0] || edges[a][0] == edges[b][1]
                || edges[a][1] == edges[b][0] || edges[a][1] == edges[b][1];
        if (!shareANode && lines[a].intersectsLine(lines[b])) {
            cost += LINES_CROSS;
        }
        if (labels[a] != null && labels[b] != null && labels[a].intersects(labels[b])) {
            cost += LABEL_ON_LABEL;
        }
        if (labels[a] != null && labels[a].intersectsLine(lines[b])) {
            cost += LINE_ON_LABEL;
        }
        if (labels[b] != null && labels[b].intersectsLine(lines[a])) {
            cost += LINE_ON_LABEL;
        }
        return cost;
    }

    private double centreX(int node) {
        return slot[node] * SLOT_WIDTH + DiagramLayout.NODE_WIDTH / 2;
    }

    private double top(int node) {
        return rowOf[node] * (DiagramLayout.NODE_HEIGHT + DiagramLayout.LAYER_GAP);
    }

    private double centreY(int node) {
        return top(node) + DiagramLayout.NODE_HEIGHT / 2;
    }
}
