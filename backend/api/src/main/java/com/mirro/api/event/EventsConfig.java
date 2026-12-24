package com.mirro.api.event;

import com.mirro.common.config.DatabaseProperties;
import com.mirro.common.events.PgEventListener;
import com.mirro.common.events.PgEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class EventsConfig {

    /** The API's one dedicated LISTEN connection (contract section 6). */
    @Bean
    PgEventListener mirroEventsListener(DatabaseProperties databaseProperties) {
        return new PgEventListener(databaseProperties, PgEventPublisher.EVENTS_CHANNEL);
    }
}
