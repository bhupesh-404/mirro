package com.mirro.worker;

import com.mirro.common.CommonConfig;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Import;

@SpringBootApplication
// Picks up each AI provider's own settings class (mirro.ai.<provider>), so adding a provider needs no wiring here.
@ConfigurationPropertiesScan
@Import(CommonConfig.class)
public class WorkerApplication {

    public static void main(String[] args) {
        SpringApplication.run(WorkerApplication.class, args);
    }
}
