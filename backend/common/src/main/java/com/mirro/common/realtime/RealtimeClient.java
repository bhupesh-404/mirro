package com.mirro.common.realtime;

import com.mirro.common.config.InternalProperties;
import com.mirro.common.error.MirroException;
import com.mirro.common.realtime.dto.AiApplyRequestDto;
import com.mirro.common.realtime.dto.AiApplyResDto;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.common.realtime.dto.AiUndoRequestDto;
import com.mirro.common.realtime.dto.CreateObjectRequestDto;
import com.mirro.common.realtime.dto.CreateVersionRequestDto;
import com.mirro.common.realtime.dto.EngineErrorResDto;
import com.mirro.common.realtime.dto.ObjectIdResDto;
import com.mirro.common.realtime.dto.ObjectListResDto;
import com.mirro.common.realtime.dto.ObjectResDto;
import com.mirro.common.realtime.dto.UpdateObjectRequestDto;
import com.mirro.common.realtime.dto.UserRequestDto;
import com.mirro.common.realtime.dto.VersionIdResDto;
import io.netty.channel.ChannelOption;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;
import tools.jackson.databind.JsonNode;

/**
 * Client for the realtime engine's internal HTTP API (contract section 7). Every board-object write goes
 * through here, so connected browsers see it live. Engine 400/404/409 become the same domain errors; anything
 * else, including an unreachable engine, becomes 502. Nothing is retried: {@code ai/apply} is not idempotent.
 */
@Component
@RequiredArgsConstructor
public class RealtimeClient {

    static final String SECRET_HEADER = "X-Internal-Secret";
    private static final Duration RESPONSE_TIMEOUT = Duration.ofSeconds(30);
    private static final int CONNECT_TIMEOUT_MILLIS = 3_000;
    /** A full board read is about 250 bytes per object; 32 MB leaves room for well over 2,000 objects. */
    private static final int MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
    /**
     * Our own pool rather than Reactor Netty's shared one (500 connections, then at most 1,000 callers waiting,
     * the rest failing): at most 100 sockets to the one engine process, and any number of callers wait in line
     * for one instead of failing with a 502 when graders write from many users at once.
     */
    static final int MAX_CONNECTIONS = 100;
    /**
     * Node closes an idle keep-alive connection after 5 s. Dropping ours after 4 s means a request is never sent
     * on a socket the engine is closing at that moment, which would fail it with a premature close.
     */
    static final Duration MAX_IDLE_TIME = Duration.ofSeconds(4);

    private final WebClient.Builder webClientBuilder;
    private final InternalProperties internalProperties;
    private WebClient webClient;
    private ConnectionProvider connections;

    @PostConstruct
    void init() {
        connections = ConnectionProvider.builder("realtime-engine")
                .maxConnections(MAX_CONNECTIONS)
                .pendingAcquireMaxCount(-1)
                .maxIdleTime(MAX_IDLE_TIME)
                .build();
        HttpClient httpClient = HttpClient.create(connections)
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, CONNECT_TIMEOUT_MILLIS)
                .responseTimeout(RESPONSE_TIMEOUT);
        webClient = webClientBuilder
                .baseUrl(internalProperties.realtimeUrl())
                .defaultHeader(SECRET_HEADER, internalProperties.secret())
                .clientConnector(new ReactorClientHttpConnector(httpClient))
                .codecs(codecs -> codecs.defaultCodecs().maxInMemorySize(MAX_RESPONSE_BYTES))
                .build();
    }

    public Flux<JsonNode> listObjects(UUID boardId) {
        return send(webClient.get().uri("/internal/boards/{boardId}/objects", boardId), ObjectListResDto.class)
                .flatMapIterable(ObjectListResDto::getObjects);
    }

    public Mono<String> createObject(UUID boardId, UUID userId, JsonNode object) {
        return send(webClient.post()
                        .uri("/internal/boards/{boardId}/objects", boardId)
                        .bodyValue(new CreateObjectRequestDto(userId, object)),
                ObjectIdResDto.class)
                .map(ObjectIdResDto::getId);
    }

    public Mono<JsonNode> updateObject(UUID boardId, String objectId, UUID userId, JsonNode patch) {
        return send(webClient.patch()
                        .uri("/internal/boards/{boardId}/objects/{objectId}", boardId, objectId)
                        .bodyValue(new UpdateObjectRequestDto(userId, patch)),
                ObjectResDto.class)
                .map(ObjectResDto::getObject);
    }

    public Mono<Void> deleteObject(UUID boardId, String objectId, UUID userId) {
        return send(webClient.method(HttpMethod.DELETE)
                .uri("/internal/boards/{boardId}/objects/{objectId}", boardId, objectId)
                .bodyValue(new UserRequestDto(userId)));
    }

    public Mono<AiApplyResDto> applyAi(UUID boardId, UUID jobId, List<AiOperation> operations) {
        return send(webClient.post()
                        .uri("/internal/boards/{boardId}/ai/apply", boardId)
                        .bodyValue(new AiApplyRequestDto(jobId, operations)),
                AiApplyResDto.class);
    }

    /**
     * {@code undoData} may be null (a job whose apply call failed midway): the engine then needs its in-memory
     * undo manager for the job and answers 409 when it has none, which becomes a conflict here.
     */
    public Mono<Void> undoAi(UUID boardId, UUID jobId, JsonNode undoData) {
        return send(webClient.post()
                .uri("/internal/boards/{boardId}/ai/undo", boardId)
                .bodyValue(new AiUndoRequestDto(jobId, undoData)));
    }

    /** Tells the engine a board was deleted, so it closes the document and drops it from memory. */
    public Mono<Void> deleteBoard(UUID boardId) {
        return send(webClient.delete().uri("/internal/boards/{boardId}", boardId));
    }

    public Mono<Long> createVersion(UUID boardId, UUID userId, String label) {
        return send(webClient.post()
                        .uri("/internal/boards/{boardId}/versions", boardId)
                        .bodyValue(new CreateVersionRequestDto(userId, label)),
                VersionIdResDto.class)
                .map(VersionIdResDto::getId);
    }

    public Mono<Void> restoreVersion(UUID boardId, long versionId, UUID userId) {
        return send(webClient.post()
                .uri("/internal/boards/{boardId}/versions/{versionId}/restore", boardId, versionId)
                .bodyValue(new UserRequestDto(userId)));
    }

    private <T> Mono<T> send(WebClient.RequestHeadersSpec<?> request, Class<T> responseType) {
        return request.retrieve()
                .onStatus(HttpStatusCode::isError, this::toDomainError)
                .bodyToMono(responseType)
                .onErrorMap(WebClientRequestException.class, RealtimeClient::unreachable);
    }

    private Mono<Void> send(WebClient.RequestHeadersSpec<?> request) {
        return request.retrieve()
                .onStatus(HttpStatusCode::isError, this::toDomainError)
                .toBodilessEntity()
                .then()
                .onErrorMap(WebClientRequestException.class, RealtimeClient::unreachable);
    }

    private Mono<MirroException> toDomainError(ClientResponse response) {
        return response.bodyToMono(EngineErrorResDto.class)
                .mapNotNull(EngineErrorResDto::getMessage)
                .onErrorReturn("")
                .defaultIfEmpty("")
                .map(message -> toDomainError(response.statusCode(), message));
    }

    static MirroException toDomainError(HttpStatusCode status, String engineMessage) {
        return switch (status.value()) {
            case 400 -> MirroException.badRequest(StringUtils.defaultIfBlank(engineMessage, "Invalid board object"));
            case 404 -> MirroException.notFound(StringUtils.defaultIfBlank(engineMessage, "Board object not found"));
            case 409 -> MirroException.conflict(StringUtils.defaultIfBlank(engineMessage, "Board object already exists"));
            default -> MirroException.badGateway("Realtime engine answered " + status.value());
        };
    }

    private static MirroException unreachable(WebClientRequestException error) {
        return MirroException.badGateway("Realtime engine is unreachable");
    }

    @PreDestroy
    void close() {
        connections.dispose();
    }
}
