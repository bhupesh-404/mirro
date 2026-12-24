package com.mirro.worker.ai.claude;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ClaudeProviderFactoryTest {

    @Test
    void needsAnApiKey() {
        ClaudeProviderFactory factory = new ClaudeProviderFactory(new ClaudeProperties("", "claude-opus-5-5"));

        assertThat(factory.name()).isEqualTo("claude");
        assertThat(factory.missingSettings()).containsExactly("ANTHROPIC_API_KEY");
        assertThat(new ClaudeProviderFactory(new ClaudeProperties("sk-ant-test", "claude-opus-5-5")).missingSettings()).isEmpty();
    }

    @Test
    void neverPrintsTheKey() {
        assertThat(new ClaudeProperties("sk-ant-secret", "claude-opus-5-5").toString()).doesNotContain("sk-ant-secret");
    }
}
