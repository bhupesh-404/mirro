package com.mirro.worker.board;

import com.mirro.common.realtime.RealtimeClient;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

@Component
@RequiredArgsConstructor
public class BoardReader {

    private final RealtimeClient realtimeClient;
    private final JsonMapper jsonMapper;

    /** The whole board, as the engine holds it now. Layout needs all of it at once, hence the list. */
    public Mono<List<BoardItem>> read(UUID boardId) {
        return realtimeClient.listObjects(boardId)
                .map(object -> jsonMapper.treeToValue(object, BoardItem.class))
                .collectList();
    }
}
