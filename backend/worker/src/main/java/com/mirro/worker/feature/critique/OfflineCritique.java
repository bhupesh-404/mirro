package com.mirro.worker.feature.critique;

import com.mirro.worker.ai.BoardText;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/** Review comments without an AI: a standard question on the first few objects with text. */
final class OfflineCritique {

    private static final int MAX_COMMENTS = 3;
    private static final int SHORT_TEXT_LENGTH = 12;

    private OfflineCritique() {
    }

    static CritiqueAnswer answer(List<BoardText> items) {
        List<CritiqueAnswer.ObjectComment> comments = items.stream()
                .filter(item -> StringUtils.isNotBlank(item.text()))
                .limit(MAX_COMMENTS)
                .map(item -> new CritiqueAnswer.ObjectComment(item.id(), commentOn(item.text().trim())))
                .toList();
        return new CritiqueAnswer(comments);
    }

    private static String commentOn(String text) {
        return text.length() < SHORT_TEXT_LENGTH
                ? "Could you add a little more detail here, so everyone reads it the same way?"
                : "Who owns this, and what is the next step?";
    }
}
