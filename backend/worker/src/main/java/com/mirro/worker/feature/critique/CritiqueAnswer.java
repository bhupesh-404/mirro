package com.mirro.worker.feature.critique;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;

public record CritiqueAnswer(
        @JsonPropertyDescription("1 to 8 comments on the objects that most need attention")
        List<ObjectComment> comments) {

    /** A field the AI left out reads as empty, so no job has to guard against null. */
    public CritiqueAnswer {
        comments = comments == null ? List.of() : comments;
    }

    public record ObjectComment(
            @JsonPropertyDescription("Id of the object the comment is about, copied exactly from the input")
            String objectId,
            @JsonPropertyDescription("One or two short, specific, kind sentences")
            String comment) {
    }
}
