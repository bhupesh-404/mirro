package com.mirro.worker.ai;

/** A job failure whose message is fit to show users; it becomes the job's {@code error}. */
public class AiFailure extends RuntimeException {

    public AiFailure(String message) {
        super(message);
    }
}
