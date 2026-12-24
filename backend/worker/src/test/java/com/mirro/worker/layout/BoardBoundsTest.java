package com.mirro.worker.layout;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.board.BoardItem;
import java.util.List;
import org.junit.jupiter.api.Test;

class BoardBoundsTest {

    @Test
    void newContentGoesToTheRightOfEverythingTopAligned() {
        List<BoardItem> items = List.of(
                new BoardItem("a", "sticky", 0, 100, 200, 200, 1, "A"),
                new BoardItem("b", "rect", 500, -40, 160, 100, 2, "B"));

        assertThat(BoardBounds.rightOf(items)).isEqualTo(new Point(660 + BoardBounds.GAP, -40));
    }

    /** A free connector may run right-to-left (negative w): its rightmost point is x, not x + w. */
    @Test
    void handlesConnectorsWithNegativeSize() {
        List<BoardItem> items = List.of(new BoardItem("c", "connector", 900, 300, -400, -100, 1, null));

        assertThat(BoardBounds.rightOf(items)).isEqualTo(new Point(900 + BoardBounds.GAP, 200));
        assertThat(BoardBounds.topLeft(items)).isEqualTo(new Point(500, 200));
    }

    @Test
    void aFreeSpotIsKeptAsIs() {
        List<BoardItem> items = List.of(new BoardItem("a", "rect", 1000, 1000, 200, 100, 1, "A"));

        assertThat(BoardBounds.freeSpot(new Point(0, 0), 400, 300, items)).isEqualTo(new Point(0, 0));
    }

    @Test
    void aBlockedSpotMovesToTheNearestPlaceThatOverlapsNothing() {
        List<BoardItem> items = List.of(
                new BoardItem("a", "rect", 0, 0, 200, 100, 1, "A"),
                new BoardItem("b", "ellipse", 400, 0, 200, 100, 2, "B"));

        Point spot = BoardBounds.freeSpot(new Point(100, 50), 300, 200, items);

        assertThat(spot).isNotEqualTo(new Point(100, 50));
        for (BoardItem item : items) {
            boolean overlaps = spot.x() < item.right() && spot.x() + 300 > item.left()
                    && spot.y() < item.top() + item.height() && spot.y() + 200 > item.top();
            assertThat(overlaps).as("overlaps %s", item.id()).isFalse();
        }
        assertThat(Math.hypot(spot.x() - 100, spot.y() - 50)).isLessThan(500);
    }

    @Test
    void framesMoveAsOneBlockOffOtherContent() {
        BoardItem note = new BoardItem("n", "sticky", 0, 0, 200, 200, 1, "N");
        BoardItem shape = new BoardItem("s", "rect", 0, 250, 600, 100, 2, "S");
        List<ClusterLayout.Frame> frames = ClusterLayout.arrange(
                List.of(new ClusterLayout.Group("Theme", List.of(note))), new Point(0, 0));

        List<ClusterLayout.Frame> moved = ClusterLayout.clearOf(frames, List.of(shape));

        Box box = moved.getFirst().box();
        assertThat(box.y() + box.h() <= shape.top() || box.y() >= shape.top() + shape.height()
                || box.x() >= shape.right() || box.x() + box.w() <= shape.left()).isTrue();
        double dx = box.x() - frames.getFirst().box().x();
        double dy = box.y() - frames.getFirst().box().y();
        ClusterLayout.Placement before = frames.getFirst().notes().getFirst();
        ClusterLayout.Placement after = moved.getFirst().notes().getFirst();
        assertThat(after.x() - before.x()).isEqualTo(dx);
        assertThat(after.y() - before.y()).isEqualTo(dy);
    }

    @Test
    void anEmptyBoardStartsAtTheOrigin() {
        assertThat(BoardBounds.rightOf(List.of())).isEqualTo(new Point(0, 0));
    }
}
