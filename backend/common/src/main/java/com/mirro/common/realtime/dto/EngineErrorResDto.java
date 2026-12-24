package com.mirro.common.realtime.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The engine's error body, same shape as ours: {"error":"not_found","message":"..."}. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class EngineErrorResDto {

    private String error;
    private String message;
}
