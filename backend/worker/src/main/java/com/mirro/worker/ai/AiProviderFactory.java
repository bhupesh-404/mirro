package com.mirro.worker.ai;

import java.util.List;

/**
 * One pluggable AI backend. To add a provider, write an {@link AiProvider} plus a Spring bean implementing this
 * interface, with its own settings under {@code mirro.ai.<name>}; {@code AI_PROVIDER=<name>} then selects it.
 * Nothing else in the worker changes: the jobs only ever see {@link AiProvider}.
 */
public interface AiProviderFactory {

    /** The value of {@code AI_PROVIDER} that selects this provider, in lower case, for example {@code ollama}. */
    String name();

    /** Environment variables that must be set before this provider can run; empty when it is ready. */
    List<String> missingSettings();

    /** Builds the provider. Called once, and only for the selected provider. */
    AiProvider create();

    /** The model it will use, for the startup log; empty when the provider has none. */
    default String model() {
        return "";
    }
}
