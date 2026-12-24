package com.mirro.worker.ai.stub;

import com.mirro.common.config.AiProperties;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiProviderFactory;
import java.util.List;
import org.springframework.stereotype.Component;

/** {@code AI_PROVIDER=stub} (or empty): deterministic answers, no network. Also the fallback for any provider that is not ready. */
@Component
public class StubProviderFactory implements AiProviderFactory {

    @Override
    public String name() {
        return AiProperties.STUB_PROVIDER;
    }

    @Override
    public List<String> missingSettings() {
        return List.of();
    }

    @Override
    public AiProvider create() {
        return new StubAiProvider();
    }
}
