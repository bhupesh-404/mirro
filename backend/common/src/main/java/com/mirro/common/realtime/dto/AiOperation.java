package com.mirro.common.realtime.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** One step of an AI result: {@code create} carries {@code object}, {@code update} carries {@code id} and {@code patch}. */
@Data
@AllArgsConstructor
@NoArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class AiOperation {

    public static final String CREATE = "create";
    public static final String UPDATE = "update";

    private String op;
    private String id;
    private BoardObjectDraft object;
    private ObjectPatch patch;
}
