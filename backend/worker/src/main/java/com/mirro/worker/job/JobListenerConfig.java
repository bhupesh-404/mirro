package com.mirro.worker.job;

import com.mirro.common.config.DatabaseProperties;
import com.mirro.common.events.PgEventListener;
import com.mirro.common.events.PgEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class JobListenerConfig {

    /** The worker's dedicated LISTEN connection; payloads are job ids. */
    @Bean
    PgEventListener aiJobsListener(DatabaseProperties databaseProperties) {
        return new PgEventListener(databaseProperties, PgEventPublisher.AI_JOBS_CHANNEL);
    }
}
