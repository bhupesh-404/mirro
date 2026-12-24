package com.mirro.api.event;

import com.mirro.common.events.MirroEvent;
import com.mirro.common.events.PgEventListener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every {@code mirro_events} payload, parsed once and shared by all open SSE connections, plus a signal each
 * time the LISTEN connection is back after an outage (events sent meanwhile were lost).
 * <p>
 * The shared flux paces all its subscribers to the slowest one. Every subscriber therefore takes it through
 * {@link Flux#onBackpressureDrop()} first, so one client that stopped reading only loses its own events.
 */
@Component
public class MirroEventStream {

    private static final Logger LOG = LoggerFactory.getLogger(MirroEventStream.class);

    private final JsonMapper jsonMapper;
    private final Flux<MirroEvent> events;
    private final Flux<Long> reconnects;

    public MirroEventStream(PgEventListener eventListener, JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
        this.events = eventListener.payloads().mapNotNull(this::parse).share();
        this.reconnects = eventListener.reconnects();
    }

    /** Never holds up the other subscribers: what this subscriber cannot take yet is dropped for it alone. */
    public Flux<MirroEvent> events() {
        return events.onBackpressureDrop(event -> LOG.debug("A slow event stream subscriber missed a {} event", event.getType()));
    }

    /** One element each time events may have been missed, because the LISTEN connection was lost and is back. */
    public Flux<Long> reconnects() {
        return reconnects.onBackpressureDrop();
    }

    /** A malformed payload is logged and skipped; it must not end the stream for everyone. */
    private MirroEvent parse(String payload) {
        try {
            return jsonMapper.readValue(payload, MirroEvent.class);
        } catch (JacksonException e) {
            LOG.warn("Skipping malformed event payload: {}", e.getOriginalMessage());
            return null;
        }
    }
}
