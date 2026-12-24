package com.mirro.worker.ai;

import reactor.core.publisher.Mono;

/** The AI behind the facilitator: Claude, Ollama, or the offline stub. It knows nothing about the features that ask. */
public interface AiProvider {

    <T> Mono<T> ask(AiRequest<T> request);
}
