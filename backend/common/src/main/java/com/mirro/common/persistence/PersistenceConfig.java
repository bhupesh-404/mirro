package com.mirro.common.persistence;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.security.Role;
import java.util.List;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.r2dbc.convert.R2dbcCustomConversions;
import org.springframework.data.r2dbc.dialect.PostgresDialect;
import org.springframework.data.r2dbc.repository.config.EnableR2dbcRepositories;
import tools.jackson.databind.json.JsonMapper;

@Configuration
@EnableR2dbcRepositories(basePackageClasses = AiJobRepository.class)
public class PersistenceConfig {

    private static final Set<Class<? extends Enum<?>>> COLUMN_ENUMS =
            Set.of(Role.class, AiJobType.class, AiJobStatus.class, NotificationType.class);

    @Bean
    R2dbcCustomConversions r2dbcCustomConversions() {
        JsonMapper jsonMapper = JsonMapper.builder().build();
        List<Object> converters = List.of(
                new EnumConverters.ToColumn(COLUMN_ENUMS),
                new EnumConverters.FromColumn(COLUMN_ENUMS),
                new JsonConverters.ToColumn(jsonMapper),
                new JsonConverters.FromColumn(jsonMapper));
        return R2dbcCustomConversions.of(PostgresDialect.INSTANCE, converters);
    }
}
