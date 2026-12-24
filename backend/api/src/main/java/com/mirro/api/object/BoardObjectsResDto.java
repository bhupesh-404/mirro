package com.mirro.api.object;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import tools.jackson.databind.JsonNode;

/** Objects stay free-form JSON: callers may add their own keys (contract section 4), which must come back as-is. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class BoardObjectsResDto {

    private List<JsonNode> objects;
}
