package com.mirro.worker.job;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.error.MirroException;
import com.mirro.common.persistence.AiJob;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.board.BoardReader;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiJobProcessorTest {

    private final AiJob job = new AiJob(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), AiJobType.SUMMARY,
            AiJobStatus.RUNNING, 0, "Queued", null, null, null, null, null, null, null, null);
    private final List<BoardItem> board = List.of(new BoardItem("a", "sticky", 0, 0, 200, 200, 1, "Idea"));
    private final JobPlan plan = new JobPlan.BoardEdit(List.of(), "result");
    private final JobOutcome outcome = new JobOutcome("result", null);

    @Mock
    private AiJobHandler handler;
    @Mock
    private BoardReader boardReader;
    @Mock
    private JobProgress progress;
    @Mock
    private PlanApplier planApplier;

    private AiJobProcessor processor;

    @BeforeEach
    void wire() {
        when(handler.type()).thenReturn(AiJobType.SUMMARY);
        processor = new AiJobProcessor(List.of(handler), boardReader, progress, planApplier);
        when(progress.advance(any(), any())).thenReturn(Mono.just(job));
        when(boardReader.read(job.getBoardId())).thenReturn(Mono.just(board));
    }

    @Test
    void walksTheStagesInOrderAndAppliesThePlanOnce() {
        when(handler.plan(job, board)).thenReturn(Mono.just(plan));
        when(planApplier.apply(job, plan)).thenReturn(Mono.just(outcome));
        when(progress.succeed(job, outcome)).thenReturn(Mono.just(job));

        StepVerifier.create(processor.process(job)).expectNext(job).verifyComplete();

        InOrder order = inOrder(progress, boardReader, handler, planApplier);
        order.verify(progress).advance(job, JobStage.READING_BOARD);
        order.verify(boardReader).read(job.getBoardId());
        order.verify(progress).advance(job, JobStage.ASKING_AI);
        order.verify(handler).plan(job, board);
        order.verify(progress).advance(job, JobStage.PLACING_SHAPES);
        order.verify(planApplier).apply(job, plan);
        order.verify(progress).succeed(job, outcome);
        verify(progress, never()).fail(any(), anyString());
    }

    @Test
    void anAiFailureMarksTheJobFailedWithItsMessageAndWritesNothing() {
        when(handler.plan(job, board)).thenReturn(Mono.error(new AiFailure("Claude declined this request")));
        when(progress.fail(job, "Claude declined this request")).thenReturn(Mono.just(job));

        StepVerifier.create(processor.process(job)).expectNext(job).verifyComplete();

        verify(planApplier, never()).apply(any(), any());
        verify(progress, never()).succeed(any(), any());
    }

    @Test
    void anEngineFailureWhileApplyingMarksTheJobFailed() {
        when(handler.plan(job, board)).thenReturn(Mono.just(plan));
        when(planApplier.apply(job, plan)).thenReturn(Mono.error(MirroException.badGateway("Realtime engine is unreachable")));
        when(progress.fail(job, "Realtime engine is unreachable")).thenReturn(Mono.just(job));

        StepVerifier.create(processor.process(job)).expectNext(job).verifyComplete();

        verify(progress, never()).succeed(any(), any());
    }

    /** Internal details (a NullPointerException, say) stay in the log; users get a generic line. */
    @Test
    void anUnexpectedErrorGetsAGenericMessage() {
        when(handler.plan(job, board)).thenReturn(Mono.error(new IllegalStateException("bug at line 42")));
        when(progress.fail(job, "Unexpected error while running the job")).thenReturn(Mono.just(job));

        StepVerifier.create(processor.process(job)).expectNext(job).verifyComplete();
    }
}
