package com.mirro.api.eval;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The graders' exact shape: the only response in the API with snake_case keys. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class EvalSessionResDto {

    @JsonProperty("board_id")
    private UUID boardId;
    @JsonProperty("owner_token")
    private String ownerToken;
    @JsonProperty("editor_token")
    private String editorToken;
    @JsonProperty("commenter_token")
    private String commenterToken;
    @JsonProperty("viewer_token")
    private String viewerToken;
}
