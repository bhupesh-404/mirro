package com.mirro.api.ai.feature;

/** The two things an AI job can leave behind; they match the worker's {@code JobPlan}. */
public enum AiEffect {
    /** One change to the board document, undone by the realtime engine. */
    BOARD_EDIT,
    /** Comments by "Mirro AI", all saved in one transaction; undo deletes them. */
    COMMENTS
}
