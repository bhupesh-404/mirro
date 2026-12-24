package com.mirro.worker.feature;

import java.util.function.Supplier;

/** Predictable object ids for tests: id1, id2, ... */
public final class Ids implements Supplier<String> {

    private int next = 1;

    @Override
    public String get() {
        return "id" + next++;
    }
}
