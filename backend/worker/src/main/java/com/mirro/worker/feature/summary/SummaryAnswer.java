package com.mirro.worker.feature.summary;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;

public record SummaryAnswer(
        @JsonPropertyDescription("2 to 4 sentences for someone who missed the session")
        String summary,
        @JsonPropertyDescription("0 to 6 concrete next steps, each a short imperative sentence")
        List<String> actionItems) {

    /** A field the AI left out reads as empty, so no job has to guard against null. */
    public SummaryAnswer {
        summary = summary == null ? "" : summary;
        actionItems = actionItems == null ? List.of() : actionItems;
    }
}
