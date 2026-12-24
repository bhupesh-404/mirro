package com.mirro.worker.feature;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;

/** Simple word statistics for the offline answers. Not language understanding. */
public final class Keywords {

    private static final int MIN_LENGTH = 4;
    private static final Set<String> STOP_WORDS = Set.of(
            "about", "also", "and", "architecture", "build", "could", "diagram", "draw", "each", "from", "have",
            "into", "just", "make", "more", "need", "please", "should", "show", "some", "than", "that", "the",
            "their", "them", "then", "there", "they", "this", "using", "very", "what", "when", "will", "with", "would");

    private Keywords() {
    }

    /** Lower-case words of four or more letters that carry meaning, in order of appearance. */
    public static Set<String> of(String text) {
        return Arrays.stream(StringUtils.defaultString(text).toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
                .filter(word -> word.length() >= MIN_LENGTH && !STOP_WORDS.contains(word))
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }
}
