package com.mirro.worker.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.ai.stub.StubAiProvider;
import com.mirro.worker.ai.stub.StubProviderFactory;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;

/** Selection by name: the registry knows no provider by name except the stub fallback. */
class AiProviderRegistryTest {

    private final FakeFactory ready = new FakeFactory("acme", List.of());
    private final FakeFactory missingKey = new FakeFactory("other", List.of("OTHER_API_KEY"));
    private final List<AiProviderFactory> factories = List.of(new StubProviderFactory(), ready, missingKey);

    @Test
    void picksTheProviderNamedByAiProvider() {
        AiProvider provider = AiProviderRegistry.select(factories, "acme");

        assertThat(provider).isSameAs(ready.created.getFirst());
        assertThat(missingKey.created).isEmpty();
    }

    @Test
    void theStubWhenNothingIsAskedFor() {
        assertThat(AiProviderRegistry.select(factories, "stub")).isInstanceOf(StubAiProvider.class);
        assertThat(ready.created).isEmpty();
    }

    @Test
    void anUnknownNameFallsBackToTheStub() {
        assertThat(AiProviderRegistry.select(factories, "chatgpt")).isInstanceOf(StubAiProvider.class);
    }

    @Test
    void aProviderWithMissingSettingsFallsBackToTheStubWithoutBeingBuilt() {
        assertThat(AiProviderRegistry.select(factories, "other")).isInstanceOf(StubAiProvider.class);
        assertThat(missingKey.created).isEmpty();
    }

    /** A provider plugged in by name only: the registry needs no change to use it. */
    private static final class FakeFactory implements AiProviderFactory {

        private final String name;
        private final List<String> missing;
        private final List<AiProvider> created = new ArrayList<>();

        FakeFactory(String name, List<String> missing) {
            this.name = name;
            this.missing = missing;
        }

        @Override
        public String name() {
            return name;
        }

        @Override
        public List<String> missingSettings() {
            return missing;
        }

        @Override
        public AiProvider create() {
            AiProvider provider = new AiProvider() {
                @Override
                public Mono<ClusterAnswer> clusterNotes(List<BoardText> notes) {
                    return Mono.empty();
                }

                @Override
                public Mono<DiagramAnswer> draftDiagram(String prompt) {
                    return Mono.empty();
                }

                @Override
                public Mono<SummaryAnswer> summarizeBoard(List<BoardText> items) {
                    return Mono.empty();
                }

                @Override
                public Mono<CritiqueAnswer> critiqueBoard(List<BoardText> items) {
                    return Mono.empty();
                }
            };
            created.add(provider);
            return provider;
        }
    }
}
