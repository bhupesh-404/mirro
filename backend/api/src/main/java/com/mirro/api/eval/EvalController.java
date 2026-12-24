package com.mirro.api.eval;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

@RestController
@RequiredArgsConstructor
public class EvalController {

    private final EvalSessionService evalSessionService;

    @PostMapping("/api/eval/session")
    public Mono<EvalSessionResDto> createSession() {
        return evalSessionService.createSession();
    }
}
