package com.mirro.worker.job;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.worker.ai.CritiqueAnswer;
import com.mirro.worker.ai.SummaryAnswer;
import com.mirro.worker.layout.Point;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class SummaryAndCritiqueJobTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void aSummaryIsAFrameWithTheTextAndOneYellowStickyPerActionItem() {
        SummaryAnswer answer = new SummaryAnswer("We agreed on Q3 goals.", List.of("Book the venue", " ", "Send notes"));

        JobPlan.BoardEdit plan = SummaryJob.toPlan(answer, new Point(800, 0), new Ids());

        List<AiOperation> operations = plan.operations();
        assertThat(operations).extracting(operation -> operation.getObject().getType())
                .containsExactly(ObjectType.FRAME, ObjectType.TEXT, ObjectType.STICKY, ObjectType.STICKY);
        assertThat(operations.getFirst().getObject().getText()).isEqualTo("Board summary");
        assertThat(operations.getFirst().getObject().getX()).isEqualTo(800);
        assertThat(operations.get(1).getObject().getText()).isEqualTo("We agreed on Q3 goals.");
        assertThat(operations.get(2).getObject().getFill()).isEqualTo("#FFE58F");
        assertThat(operations.subList(1, 4)).allSatisfy(operation -> assertThat(operation.getObject().getFrameId()).isEqualTo("id1"));
        assertThat((Object) jsonMapper.valueToTree(plan.result())).isEqualTo(jsonMapper.readTree(
                "{\"summary\":\"We agreed on Q3 goals.\",\"actionItems\":[\"Book the venue\",\"Send notes\"],\"frameId\":\"id1\"}"));
    }

    /** Every AI comment must be pinned to an object that exists, or the web app has nowhere to show it. */
    @Test
    void critiqueKeepsOnlyCommentsOnRealObjects() {
        CritiqueAnswer answer = new CritiqueAnswer(List.of(
                new CritiqueAnswer.ObjectComment("a", " Who owns this? "),
                new CritiqueAnswer.ObjectComment("invented", "Nice"),
                new CritiqueAnswer.ObjectComment("b", "")));

        JobPlan.AiComments plan = CritiqueJob.toPlan(answer, Set.of("a", "b"));

        assertThat(plan.comments()).containsExactly(new JobPlan.DraftComment("a", "Who owns this?"));
    }
}
