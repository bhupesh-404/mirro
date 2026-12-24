package com.mirro.worker.layout;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeout;

import java.awt.geom.Line2D;
import java.awt.geom.Rectangle2D;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class DiagramLayoutTest {

    @Test
    void aChainBecomesOneNodePerLayerTopToBottom() {
        DiagramLayout.Result result = DiagramLayout.layout(List.of("a", "b", "c"), List.of(edge("a", "b"), edge("b", "c")));

        assertThat(result.nodes().get("a").y()).isZero();
        assertThat(result.nodes().get("b").y()).isEqualTo(DiagramLayout.NODE_HEIGHT + DiagramLayout.LAYER_GAP);
        assertThat(result.nodes().get("c").y()).isEqualTo(2 * (DiagramLayout.NODE_HEIGHT + DiagramLayout.LAYER_GAP));
        assertThat(result.width()).isEqualTo(DiagramLayout.NODE_WIDTH);
        assertThat(result.height()).isEqualTo(3 * DiagramLayout.NODE_HEIGHT + 2 * DiagramLayout.LAYER_GAP);
    }

    /** Longest path: d is reached in 1 step from a but in 2 via b, so it goes below b. */
    @Test
    void aNodeSitsBelowItsLowestPredecessor() {
        DiagramLayout.Result result = DiagramLayout.layout(
                List.of("a", "b", "d"), List.of(edge("a", "b"), edge("b", "d"), edge("a", "d")));

        assertThat(result.nodes().get("d").y()).isGreaterThan(result.nodes().get("b").y());
    }

    @Test
    void aCycleStillGetsALayeredLayout() {
        DiagramLayout.Result result = DiagramLayout.layout(
                List.of("a", "b", "c"), List.of(edge("a", "b"), edge("b", "c"), edge("c", "a")));

        assertThat(result.nodes()).hasSize(3);
        assertThat(result.nodes().get("a").y()).isLessThan(result.nodes().get("b").y());
        assertThat(result.nodes().get("b").y()).isLessThan(result.nodes().get("c").y());
    }

    @Test
    void barycentreOrderingAvoidsACrossing() {
        // a and b on top; x hangs under b and y under a. Input order (x, y) would cross the edges.
        DiagramLayout.Result result = DiagramLayout.layout(
                List.of("a", "b", "x", "y"), List.of(edge("b", "x"), edge("a", "y")));

        assertThat(result.nodes().get("a").x()).isLessThan(result.nodes().get("b").x());
        assertThat(result.nodes().get("y").x()).isLessThan(result.nodes().get("x").x());
    }

    @Test
    void layersAreCentredUnderTheWidestOne() {
        DiagramLayout.Result result = DiagramLayout.layout(
                List.of("root", "left", "right"), List.of(edge("root", "left"), edge("root", "right")));

        Map<String, Box> nodes = result.nodes();
        assertThat(nodes.get("root").centerX()).isEqualTo((nodes.get("left").centerX() + nodes.get("right").centerX()) / 2);
        assertThat(nodes.get("right").x() - nodes.get("left").x()).isEqualTo(DiagramLayout.NODE_WIDTH + DiagramLayout.NODE_GAP);
    }

    @Test
    void unconnectedNodesShareTheFirstLayerInInputOrder() {
        DiagramLayout.Result result = DiagramLayout.layout(List.of("p", "q"), List.of());

        assertThat(result.nodes().get("p").y()).isEqualTo(result.nodes().get("q").y());
        assertThat(result.nodes().get("p").x()).isLessThan(result.nodes().get("q").x());
    }

    /** A helper that only feeds a node far down sits right above it, not in the top row. */
    @Test
    void aSourceSitsRightAboveItsHighestSuccessor() {
        DiagramLayout.Result result = DiagramLayout.layout(List.of("a", "b", "c", "cron"),
                List.of(edge("a", "b"), edge("b", "c"), edge("cron", "c")));

        assertThat(result.nodes().get("cron").y()).isEqualTo(result.nodes().get("b").y());
        assertThat(result.nodes().get("a").y()).isZero();
    }

    /** a -> c skips a row; in a single column it would run through b. */
    @Test
    void anArrowThatSkipsARowGoesAroundTheBoxInBetween() {
        List<DiagramLayout.Edge> edges = List.of(edge("a", "b"), edge("b", "c"), edge("a", "c"));

        assertThat(problems(DiagramLayout.layout(List.of("a", "b", "c"), edges), edges)).isEmpty();
    }

    /** What gpt-oss:120b really answered for the brief's example, after dropping the return arrows. */
    @Test
    void aRealUrlShortenerAnswerIsReadable() {
        List<String> nodes = List.of("User", "Web", "Gateway", "Shortener", "Database", "Cache", "Redirect", "Analytics", "Cleanup");
        List<DiagramLayout.Edge> edges = List.of(
                edge("User", "Web", "submit URL"), edge("Web", "Gateway", "forward request"), edge("Gateway", "Shortener", "invoke"),
                edge("Shortener", "Database", "store mapping"), edge("Shortener", "Cache", "update cache"),
                edge("Shortener", "Web", "return short URL"), edge("User", "Redirect", "click short URL"),
                edge("Redirect", "Cache", "lookup cache"), edge("Cache", "Database", "miss"), edge("Database", "Redirect", "return long URL"),
                edge("Redirect", "Analytics", "log access"), edge("Analytics", "Database", "store event"), edge("Cleanup", "Database", "purge expired"));

        assertThat(problems(DiagramLayout.layout(nodes, edges), edges)).isEmpty();
    }

    /** The most nodes a diagram may have, with far more arrows than the prompt asks for. */
    @Test
    void theLargestDiagramIsLaidOutQuickly() {
        List<String> nodes = IntStream.range(0, 30).mapToObj(i -> "n" + i).toList();
        Random random = new Random(1);
        List<DiagramLayout.Edge> edges = IntStream.range(0, 45)
                .mapToObj(i -> edge("n" + random.nextInt(15), "n" + (15 + random.nextInt(15)), "label " + i))
                .toList();

        DiagramLayout.Result result = assertTimeout(Duration.ofSeconds(5), () -> DiagramLayout.layout(nodes, edges));

        assertThat(problems(result, List.of())).isEmpty();
    }

    @Test
    void theSameDiagramAlwaysLooksTheSame() {
        List<String> nodes = List.of("a", "b", "c", "d", "e");
        List<DiagramLayout.Edge> edges = List.of(edge("a", "c"), edge("b", "c"), edge("a", "d"), edge("c", "e"), edge("b", "e"));

        assertThat(DiagramLayout.layout(nodes, edges)).isEqualTo(DiagramLayout.layout(nodes, edges));
    }

    @Test
    void noNodesGiveAnEmptyLayout() {
        DiagramLayout.Result result = DiagramLayout.layout(List.of(), List.of());

        assertThat(result.nodes()).isEmpty();
        assertThat(result.width()).isZero();
        assertThat(result.height()).isZero();
    }

    /** Arrows running through a box they do not belong to, labels covering a box, and boxes covering each other. */
    private static List<String> problems(DiagramLayout.Result result, List<DiagramLayout.Edge> edges) {
        List<String> problems = new ArrayList<>();
        result.nodes().forEach((id, box) -> {
            Rectangle2D.Double area = new Rectangle2D.Double(box.x(), box.y(), box.w(), box.h());
            for (DiagramLayout.Edge edge : edges) {
                Box from = result.nodes().get(edge.from());
                Box to = result.nodes().get(edge.to());
                Line2D.Double line = new Line2D.Double(from.centerX(), from.centerY(), to.centerX(), to.centerY());
                if (!id.equals(edge.from()) && !id.equals(edge.to()) && area.intersectsLine(line)) {
                    problems.add(edge.from() + "->" + edge.to() + " runs through " + id);
                }
                double width = DiagramLayout.labelWidth(edge.label());
                if (width > 0 && area.intersects((line.x1 + line.x2 - width) / 2,
                        (line.y1 + line.y2 - DiagramLayout.LABEL_HEIGHT) / 2, width, DiagramLayout.LABEL_HEIGHT)) {
                    problems.add("label of " + edge.from() + "->" + edge.to() + " covers " + id);
                }
            }
            result.nodes().forEach((other, otherBox) -> {
                if (!id.equals(other) && area.intersects(otherBox.x(), otherBox.y(), otherBox.w(), otherBox.h())) {
                    problems.add(id + " overlaps " + other);
                }
            });
        });
        return problems;
    }

    private static DiagramLayout.Edge edge(String from, String to) {
        return edge(from, to, "");
    }

    private static DiagramLayout.Edge edge(String from, String to, String label) {
        return new DiagramLayout.Edge(from, to, label);
    }
}
