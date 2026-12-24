package com.mirro.common.realtime.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The fields an AI {@code update} operation changes: where a note moves and which frame it joins. */
@Data
@AllArgsConstructor
@NoArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ObjectPatch {

    private Double x;
    private Double y;
    private String frameId;
}
