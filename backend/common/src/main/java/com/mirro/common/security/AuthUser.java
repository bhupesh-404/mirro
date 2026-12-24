package com.mirro.common.security;

import java.util.UUID;

/** The signed-in user, read from a verified token's claims. */
public record AuthUser(UUID id, String name, String email) {
}
