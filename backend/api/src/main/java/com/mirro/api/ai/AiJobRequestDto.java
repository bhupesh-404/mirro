package com.mirro.api.ai;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.mirro.common.ai.AiJobType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Stored as the job's {@code input}; null fields are left out. Which fields a type needs is checked in its {@code AiFeatureRules}. */
@Data
@AllArgsConstructor
@NoArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class AiJobRequestDto {

    @NotNull
    private AiJobType type;
    /** cluster: the selected sticky notes. */
    @Size(max = 200)
    private List<String> objectIds;
    /** diagram: what to draw. */
    @Size(max = 2000)
    private String prompt;
    /** diagram: optional placement hint in world coordinates. */
    private Double x;
    private Double y;
}
