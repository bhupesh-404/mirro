package com.mirro.worker.ai.stub;

import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiRequest;
import reactor.core.publisher.Mono;

/**
 * Stand-in for a real AI: no network, and the same input always gives the same answer, which each feature supplies
 * itself. Used when no provider is configured, in tests, and by the graders' environment.
 */
public class StubAiProvider implements AiProvider {

    @Override
    public <T> Mono<T> ask(AiRequest<T> request) {
        return Mono.fromSupplier(request.offlineAnswer());
    }
}
