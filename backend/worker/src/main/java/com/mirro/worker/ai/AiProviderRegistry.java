package com.mirro.worker.ai;

import com.mirro.common.config.AiProperties;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Picks the AI provider named by {@code AI_PROVIDER} from every {@link AiProviderFactory} bean. An unknown name,
 * or a provider whose settings are missing, falls back to the stub with a warning, so a configuration mistake
 * never stops the worker: AI jobs still run, with the stub's simple answers.
 */
@Configuration
public class AiProviderRegistry {

    private static final Logger LOG = LoggerFactory.getLogger(AiProviderRegistry.class);

    /** Spring calls {@code close()} on shutdown when the provider is {@link AutoCloseable}, releasing its HTTP client. */
    @Bean
    AiProvider aiProvider(List<AiProviderFactory> factories, AiProperties aiProperties) {
        return select(factories, aiProperties.providerName());
    }

    static AiProvider select(List<AiProviderFactory> factories, String requested) {
        Map<String, AiProviderFactory> byName = factories.stream()
                .collect(Collectors.toMap(AiProviderFactory::name, Function.identity()));
        AiProviderFactory stub = byName.get(AiProperties.STUB_PROVIDER);
        AiProviderFactory chosen = byName.get(requested);
        if (chosen == null) {
            LOG.warn("AI_PROVIDER={} is not a known provider (known: {}): using the stub AI", requested, byName.keySet());
            return stub.create();
        }
        List<String> missing = chosen.missingSettings();
        if (!missing.isEmpty()) {
            LOG.warn("AI_PROVIDER={} needs {} to be set: using the stub AI", requested, String.join(", ", missing));
            return stub.create();
        }
        String model = chosen.model();
        LOG.info("AI provider: {}{}", chosen.name(), StringUtils.isBlank(model) ? "" : ", model " + model);
        return chosen.create();
    }
}
