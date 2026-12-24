package com.mirro.common.ai;

/** Progress values both services rely on: the worker reports them, the API and the worker's recovery read them. */
public final class AiJobProgress {

    /**
     * Saved just before the worker sends the result to the realtime engine. A job that got this far may have
     * changed the board even if it ended up failed, so it can still be undone and must never be run twice.
     */
    public static final int APPLYING = 70;

    private AiJobProgress() {
    }
}
