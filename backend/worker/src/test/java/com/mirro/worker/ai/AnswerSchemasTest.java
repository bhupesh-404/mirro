package com.mirro.worker.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.feature.cluster.ClusterAnswer;
import com.mirro.worker.feature.critique.CritiqueAnswer;
import com.mirro.worker.feature.diagram.DiagramAnswer;
import com.mirro.worker.feature.summary.SummaryAnswer;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The records are the single source of the answer shapes, for every provider. */
class AnswerSchemasTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void theClusterSchemaComesFromTheRecordWithItsDescriptions() {
        JsonNode schema = jsonMapper.readTree(AnswerSchemas.of(ClusterAnswer.class));

        assertThat(schema.path("type").asString()).isEqualTo("object");
        assertThat(schema.path("required").toString()).contains("themes");
        assertThat(schema.path("additionalProperties").toString()).isEqualTo("false");
        JsonNode theme = schema.path("properties").path("themes").path("items");
        assertThat(theme.path("properties").has("label")).isTrue();
        assertThat(theme.path("properties").path("noteIds").path("type").asString()).isEqualTo("array");
        assertThat(theme.path("properties").path("label").path("description").asString()).contains("1 to 4 words");
    }

    @Test
    void everyAnswerTypeHasItsFields() {
        assertThat(fieldsOf(DiagramAnswer.class)).containsExactlyInAnyOrder("title", "nodes", "edges");
        assertThat(fieldsOf(SummaryAnswer.class)).containsExactlyInAnyOrder("summary", "actionItems");
        assertThat(fieldsOf(CritiqueAnswer.class)).containsExactlyInAnyOrder("comments");
    }

    /** A field a model leaves out reads as empty, so the jobs never meet null. */
    @Test
    void missingFieldsReadAsEmpty() {
        DiagramAnswer diagram = jsonMapper.readValue("{\"nodes\":[{\"id\":\"n1\",\"label\":\"A\",\"shape\":\"rect\"}]}", DiagramAnswer.class);
        assertThat(diagram.title()).isEmpty();
        assertThat(diagram.edges()).isEmpty();

        ClusterAnswer cluster = jsonMapper.readValue("{\"themes\":[{\"label\":\"X\"}]}", ClusterAnswer.class);
        assertThat(cluster.themes().getFirst().noteIds()).isEmpty();

        assertThat(jsonMapper.readValue("{}", SummaryAnswer.class).actionItems()).isEmpty();
        assertThat(jsonMapper.readValue("{}", CritiqueAnswer.class).comments()).isEmpty();
    }

    private List<String> fieldsOf(Class<?> answerType) {
        return jsonMapper.readTree(AnswerSchemas.of(answerType)).path("properties").properties().stream()
                .map(Map.Entry::getKey)
                .toList();
    }
}
