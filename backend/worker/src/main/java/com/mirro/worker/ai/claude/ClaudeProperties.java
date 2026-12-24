package com.mirro.worker.ai.claude;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code mirro.ai.claude}: {@code ANTHROPIC_API_KEY} and {@code CLAUDE_MODEL}. */
@ConfigurationProperties("mirro.ai.claude")
public record ClaudeProperties(String apiKey, String model) {

    /** Never print the API key. */
    @Override
    public String toString() {
        return "ClaudeProperties[model=" + model + "]";
    }
}
