package com.mirro.worker.layout;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.board.BoardItem;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class ClusterLayoutTest {

    private static final Point ORIGIN = new Point(100, 50);

    @Test
    void theFirstFrameStartsAtTheOrigin() {
        List<ClusterLayout.Frame> frames = ClusterLayout.arrange(List.of(group("A", 1)), ORIGIN);

        assertThat(frames.getFirst().box().x()).isEqualTo(100);
        assertThat(frames.getFirst().box().y()).isEqualTo(50);
    }

    @Test
    void notesSitInANearSquareGridBelowTheTitleAndKeepTheirSize() {
        ClusterLayout.Frame frame = ClusterLayout.arrange(List.of(group("A", 4)), ORIGIN).getFirst();

        // 4 notes of 200 x 200 -> 2 columns, 2 rows.
        assertThat(frame.notes()).extracting(ClusterLayout.Placement::x).containsExactly(140.0, 360.0, 140.0, 360.0);
        assertThat(frame.notes()).extracting(ClusterLayout.Placement::y).containsExactly(110.0, 110.0, 330.0, 330.0);
        assertThat(frame.box().w()).isEqualTo(40 + 200 + 20 + 200 + 40);
        assertThat(frame.box().h()).isEqualTo(60 + 200 + 20 + 200 + 40);
    }

    @Test
    void everyNoteFitsInsideItsFrame() {
        ClusterLayout.Frame frame = ClusterLayout.arrange(List.of(group("A", 5)), ORIGIN).getFirst();

        for (ClusterLayout.Placement note : frame.notes()) {
            assertThat(note.x()).isGreaterThanOrEqualTo(frame.box().x());
            assertThat(note.y()).isGreaterThanOrEqualTo(frame.box().y() + ClusterLayout.TITLE_HEIGHT);
            assertThat(note.x() + 200).isLessThanOrEqualTo(frame.box().x() + frame.box().w());
            assertThat(note.y() + 200).isLessThanOrEqualTo(frame.box().y() + frame.box().h());
        }
    }

    @Test
    void framesFormAGridAndDoNotOverlap() {
        List<ClusterLayout.Frame> frames = ClusterLayout.arrange(
                List.of(group("A", 1), group("B", 3), group("C", 2), group("D", 1)), ORIGIN);

        // 4 themes -> 2 frames per row; the second row starts below the taller frame of the first.
        assertThat(frames.get(1).box().x()).isEqualTo(frames.get(0).box().x() + frames.get(0).box().w() + ClusterLayout.FRAME_GAP);
        double firstRowBottom = Math.max(frames.get(0).box().y() + frames.get(0).box().h(), frames.get(1).box().y() + frames.get(1).box().h());
        assertThat(frames.get(2).box().y()).isEqualTo(firstRowBottom + ClusterLayout.FRAME_GAP);
        assertThat(frames.get(2).box().x()).isEqualTo(ORIGIN.x());
        assertThat(frames).extracting(ClusterLayout.Frame::label).containsExactly("A", "B", "C", "D");
    }

    @Test
    void cellsFitTheLargestNote() {
        BoardItem small = new BoardItem("s", "sticky", 0, 0, 100, 100, 1, "small");
        BoardItem large = new BoardItem("l", "sticky", 0, 0, 300, 250, 2, "large");

        ClusterLayout.Frame frame = ClusterLayout.arrange(List.of(new ClusterLayout.Group("Mixed", List.of(small, large))), ORIGIN).getFirst();

        assertThat(frame.notes().get(1).x() - frame.notes().get(0).x()).isEqualTo(300 + ClusterLayout.NOTE_GAP);
        assertThat(frame.box().h()).isEqualTo(60 + 250 + 40);
    }

    private static ClusterLayout.Group group(String label, int noteCount) {
        List<BoardItem> notes = IntStream.range(0, noteCount)
                .mapToObj(i -> new BoardItem(label + i, "sticky", i * 10, i * 10, 200, 200, i, "note " + i))
                .toList();
        return new ClusterLayout.Group(label, notes);
    }
}
