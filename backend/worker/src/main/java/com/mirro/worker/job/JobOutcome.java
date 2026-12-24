package com.mirro.worker.job;

import tools.jackson.databind.JsonNode;

/** What a finished job stores: the result users see, and the engine's undo data (null for comments). */
public record JobOutcome(Object result, JsonNode undoData) {
}
