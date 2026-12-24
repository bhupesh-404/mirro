package com.mirro.worker.job;

import java.util.List;
import java.util.UUID;

/** The {@code result} JSON of a job that left comments (contract 5.6). Undo deletes the comments listed here. */
record PostedComments(List<UUID> commentIds) {
}
