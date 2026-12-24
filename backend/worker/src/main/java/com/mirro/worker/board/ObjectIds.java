package com.mirro.worker.board;

import java.security.SecureRandom;
import org.springframework.stereotype.Component;

/**
 * Ids for objects the AI creates, in the board's own format: 21-character nanoids. The worker picks them
 * itself so that later operations of the same job can refer to them (a node inside its frame, a connector's ends).
 */
@Component
public class ObjectIds {

    private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
    private static final int LENGTH = 21;

    private final SecureRandom random = new SecureRandom();

    public String next() {
        StringBuilder id = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) {
            id.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        }
        return id.toString();
    }
}
