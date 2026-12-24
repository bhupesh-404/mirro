package com.mirro.common.realtime.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.mirro.common.realtime.ObjectType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** A new board object for an AI {@code create} operation. Unset fields take the engine's defaults. */
@Data
@Builder
@AllArgsConstructor
@NoArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class BoardObjectDraft {

    private String id;
    private ObjectType type;
    private Double x;
    private Double y;
    private Double w;
    private Double h;
    private String text;
    private String fill;
    private Integer fontSize;
    /** Stacking order; when unset the engine puts the object on top. */
    private Double z;
    private String frameId;
    private String from;
    private String to;
}
