package com.mirro.api.board;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import com.mirro.common.error.MirroException;
import com.mirro.common.security.Role;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

/** What happens when the database answers in an unlucky order, which the API tests only hit now and then. */
@ExtendWith(MockitoExtension.class)
class BoardServiceTest {

    private final UUID boardId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();

    @Mock
    private BoardRepository boardRepository;
    @Mock
    private BoardAccessService boardAccessService;
    @InjectMocks
    private BoardService service;

    /** An empty answer would reach the client as 200 without a body. */
    @Test
    void aMissingBoardIsNotFoundEvenWhenTheRoleCheckAnswersLast() {
        when(boardAccessService.requireRole(boardId, userId, Role.VIEWER))
                .thenReturn(Mono.delay(Duration.ofMillis(50)).then(Mono.error(MirroException.notFound("Board not found"))));
        lenient().when(boardRepository.findById(any(UUID.class))).thenReturn(Mono.empty());

        StepVerifier.create(service.get(boardId, userId)).expectErrorMessage("Board not found").verify(Duration.ofSeconds(5));
    }

    @Test
    void aBoardDeletedRightAfterTheRoleCheckIsNotFound() {
        when(boardAccessService.requireRole(boardId, userId, Role.VIEWER)).thenReturn(Mono.just(Role.VIEWER));
        when(boardRepository.findById(boardId)).thenReturn(Mono.empty());

        StepVerifier.create(service.get(boardId, userId)).expectErrorMessage("Board not found").verify(Duration.ofSeconds(5));
    }
}
