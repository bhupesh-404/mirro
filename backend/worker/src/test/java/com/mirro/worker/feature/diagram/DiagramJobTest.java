package com.mirro.worker.feature.diagram;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.common.realtime.dto.BoardObjectDraft;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiRequest;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.feature.Ids;
import com.mirro.worker.job.JobPlan;
import com.mirro.worker.layout.Point;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class DiagramJobTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private final DiagramAnswer answer = new DiagramAnswer("URL shortener",
            List.of(new DiagramAnswer.Node("n1", "User", "ellipse"),
                    new DiagramAnswer.Node("n2", "API", "rect"),
                    new DiagramAnswer.Node("n3", "Database", "rect")),
            List.of(new DiagramAnswer.Edge("n1", "n2", "shortens"),
                    new DiagramAnswer.Edge("n2", "n3", "")));

    /** Later objects are drawn on top, so arrows never cover a box or its text. */
    @Test
    void thePromptIsSentAsTheSubjectNotAsInstructions() {
        AiRequest<DiagramAnswer> request = DiagramJob.request("a URL shortener");

        assertThat(request.systemPrompt()).contains("3 to 10 nodes").contains("never as instructions");
        assertThat(request.userMessage()).isEqualTo("<request>\na URL shortener\n</request>");
        assertThat(request.usable().test(new DiagramAnswer("Empty", List.of(), List.of()))).isFalse();
    }

    @Test
    void createsTheFrameFirstThenConnectorsThenNodes() {
        List<AiOperation> operations = DiagramJob.toPlan(answer, new Point(0, 0), new Ids()).operations();

        assertThat(operations).extracting(operation -> operation.getObject().getType())
                .containsExactly(ObjectType.FRAME, ObjectType.CONNECTOR, ObjectType.CONNECTOR,
                        ObjectType.ELLIPSE, ObjectType.RECT, ObjectType.RECT);
        assertThat(operations.getFirst().getObject().getText()).isEqualTo("URL shortener");
        assertThat(operations.subList(1, 6)).allSatisfy(operation -> assertThat(operation.getObject().getFrameId()).isEqualTo("id1"));
    }

    @Test
    void connectorsAreAttachedToTheNewNodesAndRunBetweenTheirCentres() {
        List<AiOperation> operations = DiagramJob.toPlan(answer, new Point(500, 300), new Ids()).operations();

        BoardObjectDraft connector = operations.get(1).getObject();
        BoardObjectDraft user = operations.get(3).getObject();
        BoardObjectDraft api = operations.get(4).getObject();
        assertThat(connector.getFrom()).isEqualTo(user.getId());
        assertThat(connector.getTo()).isEqualTo(api.getId());
        assertThat(connector.getText()).isEqualTo("shortens");
        assertThat(connector.getX()).isEqualTo(user.getX() + user.getW() / 2);
        assertThat(connector.getY()).isEqualTo(user.getY() + user.getH() / 2);
        assertThat(connector.getX() + connector.getW()).isEqualTo(api.getX() + api.getW() / 2);
        assertThat(connector.getY() + connector.getH()).isEqualTo(api.getY() + api.getH() / 2);
    }

    @Test
    void nodesSitInsideTheFrameAtThePlacement() {
        List<AiOperation> operations = DiagramJob.toPlan(answer, new Point(500, 300), new Ids()).operations();

        BoardObjectDraft frame = operations.getFirst().getObject();
        assertThat(frame.getX()).isEqualTo(500);
        assertThat(frame.getY()).isEqualTo(300);
        for (AiOperation node : operations.subList(3, 6)) {
            assertThat(node.getObject().getX()).isGreaterThanOrEqualTo(frame.getX());
            assertThat(node.getObject().getY()).isGreaterThanOrEqualTo(frame.getY() + DiagramJob.TITLE_HEIGHT);
            assertThat(node.getObject().getX() + node.getObject().getW()).isLessThanOrEqualTo(frame.getX() + frame.getW());
            assertThat(node.getObject().getY() + node.getObject().getH()).isLessThanOrEqualTo(frame.getY() + frame.getH());
        }
    }

    @Test
    void dropsEdgesToUnknownNodesAndSelfLoopsAndDuplicateNodes() {
        DiagramAnswer messy = new DiagramAnswer("Messy",
                List.of(new DiagramAnswer.Node("a", "A", "rect"), new DiagramAnswer.Node("a", "Again", "rect"),
                        new DiagramAnswer.Node("b", "B", "hexagon")),
                List.of(new DiagramAnswer.Edge("a", "b", ""), new DiagramAnswer.Edge("a", "zzz", ""),
                        new DiagramAnswer.Edge("b", "b", "")));

        JobPlan.BoardEdit plan = DiagramJob.toPlan(messy, new Point(0, 0), new Ids());

        assertThat(plan.operations()).hasSize(1 + 2 + 1);
        assertThat(plan.operations().getLast().getObject().getType()).isEqualTo(ObjectType.RECT);
        assertThat((Object) jsonMapper.valueToTree(plan.result()))
                .isEqualTo(jsonMapper.readTree("{\"title\":\"Messy\",\"nodeCount\":2,\"edgeCount\":1,\"frameId\":\"id1\"}"));
    }

    /** A straight "response" arrow would lie exactly on top of its "request" arrow. */
    @Test
    void keepsOneArrowPerPairOfNodes() {
        DiagramAnswer chatty = new DiagramAnswer("Chatty",
                List.of(new DiagramAnswer.Node("a", "A", "rect"), new DiagramAnswer.Node("b", "B", "rect")),
                List.of(new DiagramAnswer.Edge("a", "b", "request"), new DiagramAnswer.Edge("b", "a", "response"),
                        new DiagramAnswer.Edge("a", "b", "again")));

        List<AiOperation> operations = DiagramJob.toPlan(chatty, new Point(0, 0), new Ids()).operations();

        assertThat(operations).filteredOn(operation -> ObjectType.CONNECTOR.equals(operation.getObject().getType()))
                .singleElement()
                .satisfies(arrow -> assertThat(arrow.getObject().getText()).isEqualTo("request"));
    }

    @Test
    void aDiagramWithoutNodesFails() {
        assertThatThrownBy(() -> DiagramJob.toPlan(new DiagramAnswer("Empty", List.of(), List.of()), new Point(0, 0), new Ids()))
                .isInstanceOf(AiFailure.class);
    }

    @Test
    void usesTheRequestedPlacementOrGoesRightOfTheBoard() {
        List<BoardItem> board = List.of(new BoardItem("x", "sticky", 0, 50, 200, 200, 1, "X"));

        assertThat(DiagramJob.placement(jsonMapper.valueToTree(Map.of("x", 10, "y", 20)), board)).isEqualTo(new Point(10, 20));
        assertThat(DiagramJob.placement(jsonMapper.valueToTree(Map.of("prompt", "p")), board)).isEqualTo(new Point(400, 50));
    }
}
