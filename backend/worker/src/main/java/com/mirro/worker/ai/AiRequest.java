package com.mirro.worker.ai;

import java.util.function.Predicate;
import java.util.function.Supplier;

/**
 * One question for the AI, written by the feature that asks it. A provider only carries it out, so a new feature
 * never changes a provider.
 *
 * @param answerType    record the answer is read into; its fields and descriptions become the JSON schema
 * @param systemPrompt  what the AI has to do
 * @param userMessage   what it works on, wrapped by {@link AiPrompts}
 * @param usable        whether an answer has what the feature needs; a provider that cannot enforce the schema asks
 *                      once more when it does not
 * @param offlineAnswer the answer without an AI, for the stub: same input, same answer
 */
public record AiRequest<T>(Class<T> answerType, String systemPrompt, String userMessage, Predicate<T> usable,
                           Supplier<T> offlineAnswer) {
}
