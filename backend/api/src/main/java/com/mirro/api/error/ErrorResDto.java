package com.mirro.api.error;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The one error body of the contract: {@code {"error":"not_found","message":"Board not found"}}. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class ErrorResDto {

    private String error;
    private String message;
}
