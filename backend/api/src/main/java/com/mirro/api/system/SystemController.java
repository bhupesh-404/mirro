package com.mirro.api.system;

import com.mirro.api.config.ApiProperties;
import com.mirro.common.config.AiProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public, unauthenticated facts about this deployment. */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class SystemController {

    private final ApiProperties apiProperties;
    private final AiProperties aiProperties;

    @GetMapping("/config")
    public ConfigResDto config() {
        return new ConfigResDto(apiProperties.evalHooksEnabled(), aiProperties.providerName());
    }

    @GetMapping("/health")
    public HealthResDto health() {
        return new HealthResDto("ok");
    }
}
