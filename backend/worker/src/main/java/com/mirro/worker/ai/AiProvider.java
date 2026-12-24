package com.mirro.worker.ai;

import java.util.List;
import reactor.core.publisher.Mono;

/** The AI behind the facilitator: Claude in production, a deterministic stub without an API key. */
public interface AiProvider {

    Mono<ClusterAnswer> clusterNotes(List<BoardText> notes);

    Mono<DiagramAnswer> draftDiagram(String prompt);

    Mono<SummaryAnswer> summarizeBoard(List<BoardText> items);

    Mono<CritiqueAnswer> critiqueBoard(List<BoardText> items);
}
