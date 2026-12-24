package com.mirro.common.persistence;

import java.util.UUID;

/** Users that the Flyway migration creates. */
public final class SystemUsers {

    /** "Mirro AI": the author of AI critique comments. Its password hash is unusable, so nobody can sign in as it. */
    public static final UUID MIRRO_AI = UUID.fromString("00000000-0000-0000-0000-0000000000a1");

    private SystemUsers() {
    }
}
