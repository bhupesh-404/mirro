package com.mirro.worker.ai.ollama;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code mirro.ai.ollama}: {@code OLLAMA_API_KEY}, {@code OLLAMA_BASE_URL} and {@code OLLAMA_MODEL}. */
@ConfigurationProperties("mirro.ai.ollama")
public record OllamaProperties(String apiKey, String baseUrl, String model) {

    /** Never print the API key. */
    @Override
    public String toString() {
        return "OllamaProperties[baseUrl=" + baseUrl + ", model=" + model + "]";
    }
}
