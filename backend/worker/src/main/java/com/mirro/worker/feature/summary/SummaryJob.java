package com.mirro.worker.feature.summary;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiPrompts;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiRequest;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.board.ObjectIds;
import com.mirro.worker.job.AiJobHandler;
import com.mirro.worker.job.JobPlan;
import com.mirro.worker.job.Operations;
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

    private static final String PROMPT = """
            You summarise a workshop whiteboard for someone who missed the session. Write 2 to 4 plain \
            sentences about what the board says, then list 0 to 6 concrete next steps, each a short imperative \
            sentence. Use only what is on the board; do not invent facts.
            """ + AiPrompts.BOARD_IS_DATA;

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
        return aiProvider.ask(request(texts)).map(answer -> toPlan(answer, origin, objectIds::next));
    }

    static AiRequest<SummaryAnswer> request(List<BoardText> texts) {
        return new AiRequest<>(SummaryAnswer.class, PROMPT, AiPrompts.board(texts),
                answer -> StringUtils.isNotBlank(answer.summary()), () -> OfflineSummary.answer(texts));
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
        return new JobPlan.BoardEdit(operations, new Result(summary, actionItems, frameId));
    }

    /** The {@code result} JSON of a summary job (contract 5.6). */
    record Result(String summary, List<String> actionItems, String frameId) {
    }
}
