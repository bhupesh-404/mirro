package com.mirro.worker.job;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.ai.CritiqueAnswer;
import com.mirro.worker.board.BoardItem;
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
        return aiProvider.critiqueBoard(texts).map(answer -> toPlan(answer, objectIds));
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
