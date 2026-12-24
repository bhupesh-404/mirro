package com.mirro.common.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AiPropertiesTest {

    @Test
    void anEmptyProviderMeansTheStub() {
        assertThat(new AiProperties(null, 5, 50).providerName()).isEqualTo("stub");
        assertThat(new AiProperties("  ", 5, 50).providerName()).isEqualTo("stub");
    }

    @Test
    void theProviderNameIsTrimmedAndLowerCase() {
        assertThat(new AiProperties(" Ollama ", 5, 50).providerName()).isEqualTo("ollama");
        assertThat(new AiProperties("CLAUDE", 5, 50).providerName()).isEqualTo("claude");
    }
}
