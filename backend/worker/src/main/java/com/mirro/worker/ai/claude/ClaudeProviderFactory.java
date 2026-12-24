package com.mirro.worker.ai.claude;

import com.anthropic.client.okhttp.AnthropicOkHttpClientAsync;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiProviderFactory;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** {@code AI_PROVIDER=claude}: Claude through the Anthropic Java SDK. */
@Component
@RequiredArgsConstructor
public class ClaudeProviderFactory implements AiProviderFactory {

    private final ClaudeProperties properties;
    private final JsonMapper jsonMapper;

    @Override
    public String name() {
        return "claude";
    }

    @Override
    public List<String> missingSettings() {
        List<String> missing = new ArrayList<>();
        if (StringUtils.isBlank(properties.apiKey())) {
            missing.add("ANTHROPIC_API_KEY");
        }
        if (StringUtils.isBlank(properties.model())) {
            missing.add("CLAUDE_MODEL");
        }
        return missing;
    }

    @Override
    public AiProvider create() {
        return new ClaudeAiProvider(AnthropicOkHttpClientAsync.builder().apiKey(properties.apiKey()).build(), properties.model(), jsonMapper);
    }

    @Override
    public String model() {
        return properties.model();
    }
}
