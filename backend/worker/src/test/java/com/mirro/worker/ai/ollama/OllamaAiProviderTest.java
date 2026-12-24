package com.mirro.worker.ai.ollama;

import static org.assertj.core.api.Assertions.assertThat;

import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiPrompts;
import com.mirro.worker.ai.AiRequest;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.feature.cluster.ClusterAnswer;
import com.mirro.worker.feature.diagram.DiagramAnswer;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.test.StepVerifier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The real provider against a local fake of Ollama's /api/chat: no network, no key. */
class OllamaAiProviderTest {

    private static final String MODEL = "test-model";
    private static final String CLUSTER_JSON = "{\"themes\":[{\"label\":\"Onboarding\",\"noteIds\":[\"n1\",\"n2\"]}]}";

    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private MockWebServer ollama;

    @BeforeEach
    void start() throws IOException {
        ollama = new MockWebServer();
        ollama.start();
    }

    @AfterEach
    void stop() throws IOException {
        ollama.shutdown();
    }

    private OllamaAiProvider provider(String apiKey) {
        String baseUrl = ollama.url("/").toString();
        return (OllamaAiProvider) new OllamaProviderFactory(new OllamaProperties(apiKey, baseUrl, MODEL), jsonMapper).create();
    }

    @Test
    void sendsTheSchemaAndReadsTheAnswer() throws InterruptedException {
        reply(CLUSTER_JSON, "stop");

        StepVerifier.create(provider("test-key").ask(cluster(new BoardText("n1", "sticky", "Welcome email"))))
                .assertNext(answer -> {
                    assertThat(answer.themes()).extracting(ClusterAnswer.Theme::label).containsExactly("Onboarding");
                    assertThat(answer.themes().getFirst().noteIds()).containsExactly("n1", "n2");
                })
                .verifyComplete();

        RecordedRequest request = ollama.takeRequest(1, TimeUnit.SECONDS);
        assertThat(request.getPath()).isEqualTo("/api/chat");
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer test-key");
        JsonNode body = jsonMapper.readTree(request.getBody().readUtf8());
        assertThat(body.path("model").asString()).isEqualTo(MODEL);
        assertThat(body.path("stream").booleanValue()).isFalse();
        assertThat(body.path("format").path("properties").has("themes")).isTrue();
        String system = body.path("messages").get(0).path("content").asString();
        assertThat(system).contains("Group the sticky notes").contains("JSON schema").contains("\"themes\"");
        assertThat(body.path("messages").get(1).path("content").asString()).contains("<board>").contains("Welcome email");
    }

    /** Open models often wrap JSON in a code fence or a sentence; only the object is read. */
    @Test
    void readsJsonWrappedInACodeFence() {
        reply("Sure! Here it is:\n```json\n" + CLUSTER_JSON + "\n```", "stop");

        StepVerifier.create(provider("test-key").ask(cluster()))
                .assertNext(answer -> assertThat(answer.themes()).hasSize(1))
                .verifyComplete();
    }

    @Test
    void asksOnceMoreWhenTheFirstAnswerIsNotUsable() {
        reply("I cannot produce JSON right now.", "stop");
        reply("{\"title\":\"Shop\",\"nodes\":[{\"id\":\"n1\",\"label\":\"Web\",\"shape\":\"rect\"}],\"edges\":[]}", "stop");

        StepVerifier.create(provider("test-key").ask(diagram("draw a shop")))
                .assertNext(answer -> assertThat(answer.nodes()).extracting(DiagramAnswer.Node::label).containsExactly("Web"))
                .verifyComplete();
        assertThat(ollama.getRequestCount()).isEqualTo(2);
    }

    @Test
    void givesUpWithAClearMessageAfterTwoUnusableAnswers() {
        reply("{\"nodes\":[]}", "stop");
        reply("not json", "stop");

        StepVerifier.create(provider("test-key").ask(diagram("draw a shop")))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOf(AiFailure.class)
                        .hasMessage("Ollama's answer did not match the expected format"))
                .verify();
        assertThat(ollama.getRequestCount()).isEqualTo(2);
    }

    @Test
    void aCutOffAnswerIsAFailureAndIsNotRetried() {
        reply("{\"themes\":[", "length");

        StepVerifier.create(provider("test-key").ask(cluster()))
                .expectErrorMessage("Ollama's answer was too long and got cut off")
                .verify();
        assertThat(ollama.getRequestCount()).isEqualTo(1);
    }

    @Test
    void explainsAWrongKeyAndAnUnknownModel() {
        ollama.enqueue(new MockResponse().setResponseCode(401).setBody("{\"error\":\"unauthorized\"}"));
        StepVerifier.create(provider("bad-key").ask(cluster()))
                .expectErrorMessage("Ollama rejected the API key (HTTP 401)")
                .verify();

        ollama.enqueue(new MockResponse().setResponseCode(404).setBody("{\"error\":\"model 'test-model' not found\"}"));
        StepVerifier.create(provider("test-key").ask(cluster()))
                .expectErrorMessage("Ollama has no model named test-model")
                .verify();
    }

    /** A local Ollama needs no key, so none is sent. */
    @Test
    void sendsNoAuthorizationWithoutAKey() throws InterruptedException {
        reply(CLUSTER_JSON, "stop");

        StepVerifier.create(provider("").ask(cluster())).expectNextCount(1).verifyComplete();

        assertThat(ollama.takeRequest(1, TimeUnit.SECONDS).getHeader("Authorization")).isNull();
    }

    @Test
    void extractsTheJsonObjectFromAReply() {
        assertThat(OllamaAiProvider.extractJson("```json\n{\"a\":1}\n```")).isEqualTo("{\"a\":1}");
        assertThat(OllamaAiProvider.extractJson("no json here")).isNull();
    }

    private static AiRequest<ClusterAnswer> cluster(BoardText... notes) {
        return new AiRequest<>(ClusterAnswer.class, "Group the sticky notes", AiPrompts.board(List.of(notes)),
                answer -> !answer.themes().isEmpty(), () -> null);
    }

    private static AiRequest<DiagramAnswer> diagram(String prompt) {
        return new AiRequest<>(DiagramAnswer.class, "Draw a diagram", AiPrompts.request(prompt),
                answer -> !answer.nodes().isEmpty(), () -> null);
    }

    private void reply(String content, String doneReason) {
        String body = jsonMapper.writeValueAsString(jsonMapper.createObjectNode()
                .put("model", MODEL)
                .put("done", true)
                .put("done_reason", doneReason)
                .set("message", jsonMapper.createObjectNode().put("role", "assistant").put("content", content)));
        ollama.enqueue(new MockResponse().setHeader("Content-Type", "application/json").setBody(body));
    }
}
