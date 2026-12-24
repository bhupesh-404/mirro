package com.mirro.worker.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.events.PgEventPublisher;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.Comment;
import com.mirro.common.persistence.CommentRepository;
import com.mirro.common.persistence.SystemUsers;
import com.mirro.common.realtime.RealtimeClient;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class PlanApplierTest {

    private final AiJob job = new AiJob(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), AiJobType.CRITIQUE,
            AiJobStatus.RUNNING, 70, "Placing shapes", null, null, null, null, null, null, null, null);

    @Mock
    private RealtimeClient realtimeClient;
    @Mock
    private CommentRepository commentRepository;
    @Mock
    private PgEventPublisher eventPublisher;
    @Mock
    private TransactionalOperator transactionalOperator;
    @InjectMocks
    private PlanApplier planApplier;

    /** A failure halfway must not leave half the AI's comments behind on a job that then counts as failed. */
    @Test
    @SuppressWarnings({"unchecked", "rawtypes"})
    void savesEveryCritiqueCommentInsideOneTransaction() {
        AtomicBoolean inTransaction = new AtomicBoolean();
        when(transactionalOperator.transactional(any(Mono.class))).thenAnswer(invocation -> ((Mono) invocation.getArgument(0))
                .doOnSubscribe(subscription -> inTransaction.set(true))
                .doFinally(signal -> inTransaction.set(false)));
        when(commentRepository.save(any(Comment.class))).thenAnswer(invocation -> {
            Comment comment = invocation.getArgument(0);
            comment.setId(UUID.randomUUID());
            return inTransaction.get() ? Mono.just(comment) : Mono.error(new IllegalStateException("saved outside the transaction"));
        });
        when(eventPublisher.publishComment(any(), any(), any(), any())).thenReturn(Mono.empty());
        JobPlan.AiComments plan = new JobPlan.AiComments(List.of(
                new JobPlan.DraftComment("a", "Who owns this?"), new JobPlan.DraftComment("b", "Duplicate of a?")));

        StepVerifier.create(planApplier.apply(job, plan))
                .assertNext(outcome -> {
                    assertThat(((JobResults.Critique) outcome.result()).commentIds()).hasSize(2);
                    assertThat(outcome.undoData()).isNull();
                })
                .verifyComplete();
        verify(transactionalOperator).transactional(any(Mono.class));
        verify(commentRepository, times(2)).save(argThat(comment -> SystemUsers.MIRRO_AI.equals(comment.getAuthorId())));
    }
}
