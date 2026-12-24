package com.mirro.worker.feature.cluster;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;

/** Structured output for clustering; the SDK derives the JSON schema from these records. */
public record ClusterAnswer(
        @JsonPropertyDescription("2 to 4 themes. Every note id appears in exactly one theme.")
        List<Theme> themes) {

    /** A field the AI left out reads as empty, so no job has to guard against null. */
    public ClusterAnswer {
        themes = themes == null ? List.of() : themes;
    }

    public record Theme(
            @JsonPropertyDescription("Short theme name, 1 to 4 words, in the language of the notes")
            String label,
            @JsonPropertyDescription("Ids of the notes in this theme, copied exactly from the input")
            List<String> noteIds) {

        public Theme {
            label = label == null ? "" : label;
            noteIds = noteIds == null ? List.of() : noteIds;
        }
    }
}
