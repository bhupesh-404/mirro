package com.mirro.worker.ai.stub;

import com.mirro.worker.ai.AiRequest;
import org.junit.jupiter.api.Test;
import reactor.test.StepVerifier;

class StubAiProviderTest {

    @Test
    void givesTheFeaturesOwnOfflineAnswerWithoutTouchingTheNetwork() {
        AiRequest<String> request = new AiRequest<>(String.class, "prompt", "message", answer -> true, () -> "offline");

        StepVerifier.create(new StubAiProvider().ask(request)).expectNext("offline").verifyComplete();
    }
}
