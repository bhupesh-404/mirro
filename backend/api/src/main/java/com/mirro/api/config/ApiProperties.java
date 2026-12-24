package com.mirro.api.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * @param evalHooksEnabled {@code EVAL_HOOKS_ENABLED}: turns on {@code POST /api/eval/session} for the graders' tests
 * @param publicBaseUrl    {@code PUBLIC_BASE_URL}: the address share links point at
 */
@Validated
@ConfigurationProperties("mirro.api")
public record ApiProperties(@NotNull Boolean evalHooksEnabled, @NotBlank String publicBaseUrl) {
}
