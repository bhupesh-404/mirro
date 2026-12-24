package com.mirro.worker.job;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.ai.SummaryAnswer;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.board.ObjectIds;
import com.mirro.worker.layout.BoardBounds;
import com.mirro.worker.layout.Point;
import com.mirro.worker.layout.SummaryLayout;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Writes a "Board summary" frame with the summary and one sticky note per action item. */
@Component
@RequiredArgsConstructor
class SummaryJob implements AiJobHandler {

    static final String FRAME_TITLE = "Board summary";
    static final String ACTION_ITEM_FILL = "#FFE58F";
    static final int MAX_ACTION_ITEMS = 9;

    private final AiProvider aiProvider;
    private final ObjectIds objectIds;

    @Override
    public AiJobType type() {
        return AiJobType.SUMMARY;
    }

    @Override
    public Mono<JobPlan> plan(AiJob job, List<BoardItem> board) {
        List<BoardText> texts = board.stream().filter(BoardItem::hasText).map(BoardText::of).toList();
        if (texts.isEmpty()) {
            return Mono.error(new AiFailure("The board has no text to summarize yet"));
        }
        Point origin = BoardBounds.rightOf(board);
        return aiProvider.summarizeBoard(texts).map(answer -> toPlan(answer, origin, objectIds::next));
    }

    static JobPlan.BoardEdit toPlan(SummaryAnswer answer, Point origin, Supplier<String> newId) {
        String summary = StringUtils.defaultString(answer.summary()).trim();
        List<String> actionItems = answer.actionItems().stream()
                .filter(StringUtils::isNotBlank)
                .map(String::trim)
                .limit(MAX_ACTION_ITEMS)
                .toList();
        SummaryLayout.Result layout = SummaryLayout.arrange(origin, summary, actionItems.size());

        String frameId = newId.get();
        List<AiOperation> operations = new ArrayList<>();
        operations.add(Operations.create(Operations.shape(frameId, ObjectType.FRAME, layout.frame(), FRAME_TITLE).build()));
        operations.add(Operations.create(Operations.shape(newId.get(), ObjectType.TEXT, layout.summary(), summary)
                .frameId(frameId)
                .build()));
        for (int i = 0; i < actionItems.size(); i++) {
            operations.add(Operations.create(Operations.shape(newId.get(), ObjectType.STICKY, layout.actionItems().get(i), actionItems.get(i))
                    .fill(ACTION_ITEM_FILL)
                    .frameId(frameId)
                    .build()));
        }
        return new JobPlan.BoardEdit(operations, new JobResults.Summary(summary, actionItems, frameId));
    }
}
