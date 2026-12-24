package com.mirro.worker.feature.summary;

import com.mirro.worker.ai.BoardText;
import java.util.List;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;

/** A summary without an AI: lists the texts, and turns the first sticky notes into action items. */
final class OfflineSummary {

    private static final int MAX_LISTED = 8;
    private static final int MAX_ACTION_ITEMS = 3;

    private OfflineSummary() {
    }

    static SummaryAnswer answer(List<BoardText> items) {
        List<String> texts = items.stream().map(BoardText::text).filter(StringUtils::isNotBlank).map(String::trim).toList();
        String listed = texts.stream().limit(MAX_LISTED).map(text -> StringUtils.abbreviate(text, 60))
                .collect(Collectors.joining("; "));
        String summary = "The board has " + texts.size() + " items with text: " + listed + ".";
        List<String> actionItems = items.stream()
                .filter(item -> "sticky".equals(item.type()) && StringUtils.isNotBlank(item.text()))
                .limit(MAX_ACTION_ITEMS)
                .map(item -> "Follow up on: " + StringUtils.abbreviate(item.text().trim(), 60))
                .toList();
        return new SummaryAnswer(summary, actionItems);
    }
}
