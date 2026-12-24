package com.mirro.worker.job;

import com.mirro.common.ai.AiJobProgress;

/**
 * Progress milestones shown to users (contract 5.6). The labels name no provider: the same jobs run on any of them.
 * {@link #PLACING_SHAPES} is saved right before the engine call, so its progress is the shared "may have
 * reached the board" mark that undo and job recovery rely on.
 */
public enum JobStage {
    READING_BOARD(10, "Reading board"),
    ASKING_AI(30, "Asking the AI"),
    PLACING_SHAPES(AiJobProgress.APPLYING, "Placing shapes"),
    DONE(100, "Done");

    private final int progress;
    private final String label;

    JobStage(int progress, String label) {
        this.progress = progress;
        this.label = label;
    }

    public int progress() {
        return progress;
    }

    public String label() {
        return label;
    }
}
