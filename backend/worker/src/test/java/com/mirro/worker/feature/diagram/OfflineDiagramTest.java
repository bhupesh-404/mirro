package com.mirro.worker.feature.diagram;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class OfflineDiagramTest {

    @Test
    void drawsAChainOfThePromptsContentWords() {
        DiagramAnswer answer = OfflineDiagram.answer("Draw the architecture of a URL shortener with cache and database");

        assertThat(answer.nodes()).extracting(DiagramAnswer.Node::label)
                .containsExactly("Shortener", "Cache", "Database");
        assertThat(answer.nodes().getFirst().shape()).isEqualTo("ellipse");
        assertThat(answer.edges()).extracting(edge -> edge.from() + ">" + edge.to()).containsExactly("n1>n2", "n2>n3");
        assertThat(answer.title()).startsWith("Draw the architecture");
    }

    @Test
    void aPromptWithoutContentWordsStillGivesTwoNodes() {
        assertThat(OfflineDiagram.answer("do it").nodes()).extracting(DiagramAnswer.Node::label).containsExactly("Start", "End");
    }
}
