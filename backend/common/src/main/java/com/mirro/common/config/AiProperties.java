package com.mirro.common.config;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.Locale;
import org.apache.commons.lang3.StringUtils;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * AI settings shared by the API and the worker: which provider to use ({@code AI_PROVIDER}) and the per-user
 * rate limits. Each provider's own settings (key, model, address) live under {@code mirro.ai.<provider>} and
 * are read only by that provider in the worker.
 */
@Validated
@ConfigurationProperties("mirro.ai")
public record AiProperties(
        String provider,
        @NotNull @Positive Integer ratePerMinute,
        @NotNull @Positive Integer ratePerDay) {

    /** The provider used when {@code AI_PROVIDER} is empty, and the fallback when a provider is not ready. */
    public static final String STUB_PROVIDER = "stub";

    /** The requested provider in lower case, for example {@code claude} or {@code ollama}; {@code stub} when empty. */
    public String providerName() {
        return StringUtils.isBlank(provider) ? STUB_PROVIDER : provider.trim().toLowerCase(Locale.ROOT);
    }
}
