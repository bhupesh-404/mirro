package com.mirro.common.config;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Service-to-service settings: the shared {@code X-Internal-Secret} and the realtime engine's internal URL. */
@Validated
@ConfigurationProperties("mirro.internal")
public record InternalProperties(
        @NotBlank(message = "INTERNAL_SECRET must be set") String secret,
        @NotBlank(message = "REALTIME_INTERNAL_URL must be set") String realtimeUrl) {

    @Override
    public String toString() {
        return "InternalProperties[realtimeUrl=" + realtimeUrl + "]";
    }
}
