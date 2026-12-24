package com.mirro.worker.ai.ollama;

import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiPrompts;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AnswerSchemas;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.ai.ClusterAnswer;
import com.mirro.worker.ai.CritiqueAnswer;
import com.mirro.worker.ai.DiagramAnswer;
import com.mirro.worker.ai.SummaryAnswer;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeoutException;
import java.util.function.Predicate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import reactor.core.publisher.Mono;
import reactor.util.retry.Retry;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Ollama (Ollama Cloud, or a local server) through its {@code /api/chat} endpoint.
 * <p>
 * Each request sends the answer's JSON schema as {@code format}, which a local Ollama enforces. Ollama Cloud
 * does not enforce it, so the schema is also written into the system prompt, the reply is read leniently (text
 * or code fences around the JSON are ignored), and a reply that is not usable JSON is asked for once more.
 */
public class OllamaAiProvider implements AiProvider {

    static final Duration TIMEOUT = Duration.ofSeconds(120);
    private static final Logger LOG = LoggerFactory.getLogger(OllamaAiProvider.class);
    private static final int RETRIES_ON_BAD_ANSWER = 1;
    private static final double TEMPERATURE = 0.2;

    private final WebClient client;
    private final String model;
    private final JsonMapper jsonMapper;

    public OllamaAiProvider(WebClient client, String model, JsonMapper jsonMapper) {
        this.client = client;
        this.model = model;
        this.jsonMapper = jsonMapper;
    }

    @Override
    public Mono<ClusterAnswer> clusterNotes(List<BoardText> notes) {
        return ask(ClusterAnswer.class, AiPrompts.CLUSTER, AiPrompts.board(jsonMapper.writeValueAsString(notes)),
                answer -> !answer.themes().isEmpty());
    }

    @Override
    public Mono<DiagramAnswer> draftDiagram(String prompt) {
        return ask(DiagramAnswer.class, AiPrompts.DIAGRAM, AiPrompts.request(prompt), answer -> !answer.nodes().isEmpty());
    }

    @Override
    public Mono<SummaryAnswer> summarizeBoard(List<BoardText> items) {
        return ask(SummaryAnswer.class, AiPrompts.SUMMARY, AiPrompts.board(jsonMapper.writeValueAsString(items)),
                answer -> StringUtils.isNotBlank(answer.summary()));
    }

    @Override
    public Mono<CritiqueAnswer> critiqueBoard(List<BoardText> items) {
        return ask(CritiqueAnswer.class, AiPrompts.CRITIQUE, AiPrompts.board(jsonMapper.writeValueAsString(items)), answer -> true);
    }

    private <T> Mono<T> ask(Class<T> answerType, String systemPrompt, String userMessage, Predicate<T> usable) {
        String body = requestBody(AnswerSchemas.of(answerType), systemPrompt, userMessage);
        return Mono.defer(() -> chat(body))
                .map(reply -> readAnswer(reply, answerType, usable))
                .retryWhen(Retry.max(RETRIES_ON_BAD_ANSWER)
                        .filter(BadAnswer.class::isInstance)
                        .doBeforeRetry(signal -> LOG.warn("Ollama's answer was not usable JSON: asking again"))
                        .onRetryExhaustedThrow((spec, signal) -> signal.failure()))
                .onErrorMap(error -> !(error instanceof AiFailure), OllamaAiProvider::toAiFailure);
    }

    private Mono<String> chat(String body) {
        return client.post()
                .uri("/api/chat")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(body)
                .retrieve()
                .onStatus(HttpStatusCode::isError, response -> response.bodyToMono(String.class)
                        .defaultIfEmpty("")
                        .map(text -> httpFailure(response.statusCode().value(), text)))
                .bodyToMono(String.class)
                .timeout(TIMEOUT);
    }

    /** Non-streaming chat request: the schema goes in {@code format} and, for Ollama Cloud, in the system prompt. */
    String requestBody(String schema, String systemPrompt, String userMessage) {
        ObjectNode root = jsonMapper.createObjectNode();
        root.put("model", model);
        root.put("stream", false);
        root.set("format", jsonMapper.readTree(schema));
        root.putObject("options").put("temperature", TEMPERATURE);
        ArrayNode messages = root.putArray("messages");
        messages.addObject().put("role", "system").put("content", systemPrompt + "\n\n" + jsonInstruction(schema));
        messages.addObject().put("role", "user").put("content", userMessage);
        return jsonMapper.writeValueAsString(root);
    }

    static String jsonInstruction(String schema) {
        return "Reply with one JSON object and nothing else: no code fences, no explanation. "
                + "It must match this JSON schema:\n" + schema;
    }

    <T> T readAnswer(String reply, Class<T> answerType, Predicate<T> usable) {
        JsonNode root = jsonMapper.readTree(reply);
        if ("length".equals(root.path("done_reason").asString())) {
            throw new AiFailure("Ollama's answer was too long and got cut off");
        }
        String json = extractJson(root.path("message").path("content").asString());
        if (json == null) {
            throw new BadAnswer();
        }
        T answer;
        try {
            answer = jsonMapper.readerFor(answerType).without(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).readValue(json);
        } catch (JacksonException malformed) {
            throw new BadAnswer();
        }
        if (!usable.test(answer)) {
            throw new BadAnswer();
        }
        return answer;
    }

    /** The JSON object inside a reply: from the first '{' to the last '}', so code fences and chatter are ignored. */
    static String extractJson(String content) {
        int start = content.indexOf('{');
        int end = content.lastIndexOf('}');
        return start >= 0 && end > start ? content.substring(start, end + 1) : null;
    }

    private AiFailure httpFailure(int status, String body) {
        return switch (status) {
            case 401, 403 -> new AiFailure("Ollama rejected the API key (HTTP " + status + ")");
            case 404 -> new AiFailure(Strings.CI.contains(body, "model")
                    ? "Ollama has no model named " + model
                    : "Ollama API error (HTTP 404)");
            case 429 -> new AiFailure("Ollama is rate limited right now. Try again in a minute.");
            default -> new AiFailure("Ollama API error (HTTP " + status + ")");
        };
    }

    /** Most specific first, so users see why it failed rather than a generic error. */
    static AiFailure toAiFailure(Throwable error) {
        return switch (error) {
            case TimeoutException timeout -> new AiFailure("Ollama did not answer within " + TIMEOUT.toSeconds() + " s");
            case WebClientRequestException unreachable -> new AiFailure("Could not reach Ollama");
            case JacksonException unreadable -> new AiFailure("Ollama's reply could not be read");
            default -> new AiFailure("The Ollama call failed");
        };
    }

    /** The model answered, but not with usable JSON of the expected shape; worth asking once more. */
    static final class BadAnswer extends AiFailure {
        BadAnswer() {
            super("Ollama's answer did not match the expected format");
        }
    }
}
