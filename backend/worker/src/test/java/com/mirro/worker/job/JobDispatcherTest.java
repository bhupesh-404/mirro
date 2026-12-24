package com.mirro.worker.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.mirro.common.ai.AiJobStatus;
import com.mirro.common.ai.AiJobType;
import com.mirro.common.events.PgEventListener;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.persistence.AiJobRepository;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class JobDispatcherTest {

    private final AiJob job = new AiJob(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), AiJobType.SUMMARY,
            AiJobStatus.RUNNING, 30, "Asking the AI", null, null, null, null, null, null, null, null);

    @Mock
    private PgEventListener jobNotifications;
    @Mock
    private AiJobRepository aiJobRepository;
    @Mock
    private AiJobProcessor processor;
    @Mock
    private JobProgress progress;
    @Mock
    private JobRecovery recovery;

    private JobDispatcher dispatcher;

    @BeforeEach
    void wire() {
        when(jobNotifications.payloads()).thenReturn(Flux.never());
        when(recovery.recoverInterrupted()).thenReturn(Flux.empty());
        lenient().when(recovery.release(anyCollection())).thenReturn(Flux.empty());
        dispatcher = new JobDispatcher(jobNotifications, aiJobRepository, processor, progress, recovery);
    }

    @AfterEach
    void stopDispatching() {
        if (dispatcher.isRunning()) {
            dispatcher.stop();
        }
    }

    @Test
    void recoversInterruptedJobsBeforeClaimingAnything() {
        when(aiJobRepository.claimNext()).thenReturn(Mono.empty());

        dispatcher.start();

        verify(aiJobRepository, timeout(2_000)).claimNext();
        InOrder order = inOrder(recovery, aiJobRepository);
        order.verify(recovery).recoverInterrupted();
        order.verify(aiJobRepository).claimNext();
    }

    /** A graceful shutdown hands the job in progress back, and Spring is told only once that is done. */
    @Test
    @SuppressWarnings("unchecked")
    void aShutdownReleasesTheJobInProgressBeforeReportingItIsStopped() throws InterruptedException {
        when(aiJobRepository.claimNext()).thenReturn(Mono.just(job), Mono.empty());
        when(processor.process(job)).thenReturn(Mono.never());
        when(recovery.release(anyCollection())).thenReturn(Flux.just(job));
        dispatcher.start();
        verify(processor, timeout(2_000)).process(job);

        CountDownLatch stopped = new CountDownLatch(1);
        dispatcher.stop(stopped::countDown);

        assertThat(stopped.await(2, TimeUnit.SECONDS)).isTrue();
        verify(recovery).release(Set.of(job.getId()));
        assertThat(dispatcher.isRunning()).isFalse();
    }

    @Test
    void aShutdownWithNothingInProgressReleasesNothing() throws InterruptedException {
        when(aiJobRepository.claimNext()).thenReturn(Mono.empty());
        dispatcher.start();
        verify(aiJobRepository, timeout(2_000)).claimNext();

        CountDownLatch stopped = new CountDownLatch(1);
        dispatcher.stop(stopped::countDown);

        assertThat(stopped.await(2, TimeUnit.SECONDS)).isTrue();
        verify(recovery).release(Set.of());
    }
}
