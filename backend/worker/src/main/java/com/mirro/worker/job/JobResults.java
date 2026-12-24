package com.mirro.worker.job;

import java.util.List;
import java.util.UUID;

/** The {@code result} JSON of each job type, exactly as contract 5.6 lists it. */
final class JobResults {

    private JobResults() {
    }

    record Theme(String label, List<String> noteIds) {
    }

    record Cluster(List<Theme> themes, List<String> frameIds) {
    }

    record Diagram(String title, int nodeCount, int edgeCount, String frameId) {
    }

    record Summary(String summary, List<String> actionItems, String frameId) {
    }

    record Critique(List<UUID> commentIds) {
    }
}
