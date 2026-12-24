package com.mirro.worker.ai.ollama;

import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiProviderFactory;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code AI_PROVIDER=ollama}: Ollama Cloud ({@code https://ollama.com}, needs {@code OLLAMA_API_KEY}) or a local
 * Ollama server ({@code OLLAMA_BASE_URL=http://localhost:11434}, no key). {@code OLLAMA_MODEL} is required:
 * which models exist depends on the account or on what was pulled locally.
 */
@Component
@RequiredArgsConstructor
public class OllamaProviderFactory implements AiProviderFactory {

    private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

    private final OllamaProperties properties;
    private final JsonMapper jsonMapper;

    @Override
    public String name() {
        return "ollama";
    }

    @Override
    public List<String> missingSettings() {
        List<String> missing = new ArrayList<>();
        if (StringUtils.isBlank(properties.model())) {
            missing.add("OLLAMA_MODEL");
        }
        if (StringUtils.isBlank(properties.baseUrl())) {
            missing.add("OLLAMA_BASE_URL");
        } else if (isOllamaCloud(properties.baseUrl()) && StringUtils.isBlank(properties.apiKey())) {
            missing.add("OLLAMA_API_KEY");
        }
        return missing;
    }

    @Override
    public AiProvider create() {
        WebClient client = WebClient.builder()
                .baseUrl(Strings.CS.removeEnd(properties.baseUrl().trim(), "/"))
                .defaultHeaders(headers -> {
                    if (StringUtils.isNotBlank(properties.apiKey())) {
                        headers.setBearerAuth(properties.apiKey().trim());
                    }
                })
                .codecs(codecs -> codecs.defaultCodecs().maxInMemorySize(MAX_RESPONSE_BYTES))
                .build();
        return new OllamaAiProvider(client, properties.model().trim(), jsonMapper);
    }

    @Override
    public String model() {
        return properties.model();
    }

    /** Ollama Cloud answers only with a key; a local server needs none. */
    static boolean isOllamaCloud(String baseUrl) {
        String host = URI.create(baseUrl.trim()).getHost();
        return host != null && (host.toLowerCase(Locale.ROOT).equals("ollama.com") || host.toLowerCase(Locale.ROOT).endsWith(".ollama.com"));
    }
}
