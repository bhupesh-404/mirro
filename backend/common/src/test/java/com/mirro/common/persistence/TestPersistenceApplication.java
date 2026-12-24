package com.mirro.common.persistence;

import com.mirro.common.TestDatabase;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;

/** The configuration {@code @DataR2dbcTest} looks for: the shared repositories against the embedded database. */
@SpringBootConfiguration
@Import(PersistenceConfig.class)
public class TestPersistenceApplication {

    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.r2dbc.url", TestDatabase::r2dbcUrl);
        registry.add("spring.r2dbc.username", () -> TestDatabase.USER);
        registry.add("spring.r2dbc.password", () -> TestDatabase.PASSWORD);
    }
}
