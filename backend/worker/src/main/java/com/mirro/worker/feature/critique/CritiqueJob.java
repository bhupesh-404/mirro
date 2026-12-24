package com.mirro.worker.feature.critique;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiPrompts;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiRequest;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.job.AiJobHandler;
import com.mirro.worker.job.JobPlan;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Bonus: the AI leaves review comments on board objects; undo deletes them. */
@Component
@RequiredArgsConstructor
class CritiqueJob implements AiJobHandler {

    static final int MAX_COMMENTS = 10;

    private static final String PROMPT = """
            You are a constructive facilitator reviewing a workshop whiteboard. Leave 1 to 8 comments on the \
            objects that most need attention: unclear wording, duplicates, missing steps, unowned risks. Each \
            comment is one or two short, specific, kind sentences. objectId must be one of the ids given.
            """ + AiPrompts.BOARD_IS_DATA;

    private final AiProvider aiProvider;

    @Override
    public AiJobType type() {
        return AiJobType.CRITIQUE;
    }

    @Override
    public Mono<JobPlan> plan(AiJob job, List<BoardItem> board) {
        List<BoardText> texts = board.stream().filter(BoardItem::hasText).map(BoardText::of).toList();
        if (texts.isEmpty()) {
            return Mono.error(new AiFailure("The board has nothing to review yet"));
        }
        Set<String> objectIds = texts.stream().map(BoardText::id).collect(Collectors.toSet());
        return aiProvider.ask(request(texts)).map(answer -> toPlan(answer, objectIds));
    }

    /** Every answer is usable: a board with nothing to comment on is a valid outcome. */
    static AiRequest<CritiqueAnswer> request(List<BoardText> texts) {
        return new AiRequest<>(CritiqueAnswer.class, PROMPT, AiPrompts.board(texts), answer -> true, () -> OfflineCritique.answer(texts));
    }

    /** Keeps only comments on objects that exist, so every comment is pinned to something real. */
    static JobPlan.AiComments toPlan(CritiqueAnswer answer, Set<String> objectIds) {
        List<JobPlan.DraftComment> comments = answer.comments().stream()
                .filter(comment -> objectIds.contains(comment.objectId()) && StringUtils.isNotBlank(comment.comment()))
                .limit(MAX_COMMENTS)
                .map(comment -> new JobPlan.DraftComment(comment.objectId(), comment.comment().trim()))
                .toList();
        return new JobPlan.AiComments(comments);
    }
}
