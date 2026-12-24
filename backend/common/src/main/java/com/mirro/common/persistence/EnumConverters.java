package com.mirro.common.persistence;

import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.core.convert.TypeDescriptor;
import org.springframework.core.convert.converter.GenericConverter;
import org.springframework.data.convert.ReadingConverter;
import org.springframework.data.convert.WritingConverter;

/** The schema stores enum values in lower case ("editor", "succeeded"); Java uses the constant names. */
final class EnumConverters {

    private EnumConverters() {
    }

    @WritingConverter
    static final class ToColumn implements GenericConverter {

        private final Set<ConvertiblePair> pairs;

        ToColumn(Set<Class<? extends Enum<?>>> enumTypes) {
            this.pairs = enumTypes.stream()
                    .map(type -> new ConvertiblePair(type, String.class))
                    .collect(Collectors.toUnmodifiableSet());
        }

        @Override
        public Set<ConvertiblePair> getConvertibleTypes() {
            return pairs;
        }

        @Override
        public Object convert(Object source, TypeDescriptor sourceType, TypeDescriptor targetType) {
            return ((Enum<?>) source).name().toLowerCase(Locale.ROOT);
        }
    }

    @ReadingConverter
    static final class FromColumn implements GenericConverter {

        private final Set<ConvertiblePair> pairs;

        FromColumn(Set<Class<? extends Enum<?>>> enumTypes) {
            this.pairs = enumTypes.stream()
                    .map(type -> new ConvertiblePair(String.class, type))
                    .collect(Collectors.toUnmodifiableSet());
        }

        @Override
        public Set<ConvertiblePair> getConvertibleTypes() {
            return pairs;
        }

        @Override
        @SuppressWarnings({"unchecked", "rawtypes"})
        public Object convert(Object source, TypeDescriptor sourceType, TypeDescriptor targetType) {
            return Enum.valueOf((Class) targetType.getType(), ((String) source).toUpperCase(Locale.ROOT));
        }
    }
}
