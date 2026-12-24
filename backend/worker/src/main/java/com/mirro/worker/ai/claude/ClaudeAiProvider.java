package com.mirro.worker.ai.claude;

import com.anthropic.client.AnthropicClientAsync;
import com.anthropic.errors.AnthropicInvalidDataException;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import com.anthropic.models.beta.messages.StructuredOutputConfig;
import com.anthropic.models.beta.messages.StructuredTextBlock;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiRequest;
import java.time.Duration;
import java.util.concurrent.TimeoutException;
import reactor.core.publisher.Mono;

/**
 * Claude through the Anthropic Java SDK. Each call asks for structured JSON output (the schema comes from
 * the answer record), sets the effort explicitly, and opts into server-side refusal fallbacks. The SDK's
 * async client returns a CompletableFuture, which {@link Mono#fromFuture} wraps without blocking a thread.
 */
public class ClaudeAiProvider implements AiProvider, AutoCloseable {

    static final Duration TIMEOUT = Duration.ofSeconds(120);
    private static final long MAX_TOKENS = 16_000L;

    private final AnthropicClientAsync client;
    private final String model;

    public ClaudeAiProvider(AnthropicClientAsync client, String model) {
        this.client = client;
        this.model = model;
    }

    @Override
    public void close() {
        client.close();
    }

    @Override
    public <T> Mono<T> ask(AiRequest<T> request) {
        StructuredMessageCreateParams<T> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(MAX_TOKENS)
                .outputConfig(StructuredOutputConfig.<T>builder()
                        .format(request.answerType())
                        .effort(BetaOutputConfig.Effort.MEDIUM)
                        .build())
                // If Claude declines, the API retries the request on a fallback model it picks by refusal category.
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .fallbacksDefault()
                .system(request.systemPrompt())
                .addUserMessage(request.userMessage())
                .build();
        return Mono.fromFuture(() -> client.beta().messages().create(params))
                .timeout(TIMEOUT)
                .map(ClaudeAiProvider::answerOf)
                .onErrorMap(error -> !(error instanceof AiFailure), ClaudeAiProvider::toAiFailure);
    }

    /** Reads the typed answer, after checking the stop reason: a refusal or a cut-off answer has no usable JSON. */
    static <T> T answerOf(StructuredMessage<T> message) {
        if (message.stopReason().filter(BetaStopReason.REFUSAL::equals).isPresent()) {
            throw new AiFailure("Claude declined this request");
        }
        if (message.stopReason().filter(BetaStopReason.MAX_TOKENS::equals).isPresent()) {
            throw new AiFailure("Claude's answer was too long and got cut off");
        }
        return message.content().stream()
                .flatMap(block -> block.text().stream())
                .map(StructuredTextBlock::text)
                .findFirst()
                .orElseThrow(() -> new AiFailure("Claude returned no answer"));
    }

    /** Most specific first, so users see why it failed rather than a generic error. */
    static AiFailure toAiFailure(Throwable error) {
        return switch (error) {
            case TimeoutException timeout -> new AiFailure("Claude did not answer within " + TIMEOUT.toSeconds() + " s");
            case RateLimitException rateLimit -> new AiFailure("Claude is rate limited right now. Try again in a minute.");
            case AnthropicServiceException service -> new AiFailure("Claude API error (HTTP " + service.statusCode() + ")");
            case AnthropicIoException io -> new AiFailure("Could not reach the Claude API");
            case AnthropicInvalidDataException invalid -> new AiFailure("Claude's answer did not match the expected format");
            default -> new AiFailure("The Claude call failed");
        };
    }
}
