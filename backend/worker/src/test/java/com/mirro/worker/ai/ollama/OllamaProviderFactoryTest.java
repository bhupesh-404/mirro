package com.mirro.worker.ai.ollama;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class OllamaProviderFactoryTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private OllamaProviderFactory factory(String apiKey, String baseUrl, String model) {
        return new OllamaProviderFactory(new OllamaProperties(apiKey, baseUrl, model), jsonMapper);
    }

    @Test
    void ollamaCloudNeedsAKeyAndAModel() {
        assertThat(factory("", "https://ollama.com", "")).satisfies(f -> {
            assertThat(f.name()).isEqualTo("ollama");
            assertThat(f.missingSettings()).containsExactly("OLLAMA_MODEL", "OLLAMA_API_KEY");
        });
        assertThat(factory("key", "https://ollama.com/", "gpt-oss:120b").missingSettings()).isEmpty();
    }

    @Test
    void aLocalOllamaNeedsNoKey() {
        assertThat(factory("", "http://localhost:11434", "llama3.2").missingSettings()).isEmpty();
        assertThat(OllamaProviderFactory.isOllamaCloud("http://localhost:11434")).isFalse();
        assertThat(OllamaProviderFactory.isOllamaCloud("https://ollama.com")).isTrue();
    }
}
