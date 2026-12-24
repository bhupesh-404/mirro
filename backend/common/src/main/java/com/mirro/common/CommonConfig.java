package com.mirro.common;

import com.mirro.common.config.AiProperties;
import com.mirro.common.config.DatabaseProperties;
import com.mirro.common.config.InternalProperties;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.PersistenceConfig;
import com.mirro.common.realtime.RealtimeClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

/** Everything both the API and the worker need. JWT support is separate ({@code JwtConfig}): only the API signs tokens. */
@Configuration
@Import({PersistenceConfig.class, PgEventPublisher.class, RealtimeClient.class})
@EnableConfigurationProperties({DatabaseProperties.class, InternalProperties.class, AiProperties.class})
public class CommonConfig {
}
