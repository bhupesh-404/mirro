package com.mirro.worker.ai;

import com.github.victools.jsonschema.generator.Option;
import com.github.victools.jsonschema.generator.OptionPreset;
import com.github.victools.jsonschema.generator.SchemaGenerator;
import com.github.victools.jsonschema.generator.SchemaGeneratorConfigBuilder;
import com.github.victools.jsonschema.generator.SchemaVersion;
import com.github.victools.jsonschema.module.jackson.JacksonModule;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * JSON schemas of the answer records, for providers that are given the schema directly (in the request or the
 * prompt). The records stay the single source of truth: field names and their {@code @JsonPropertyDescription}
 * texts become the schema, every field is required and no other fields are allowed.
 */
public final class AnswerSchemas {

    private static final SchemaGenerator GENERATOR = new SchemaGenerator(createConfig());
    private static final Map<Class<?>, String> SCHEMAS = new ConcurrentHashMap<>();

    private AnswerSchemas() {
    }

    /** The schema of {@code answerType} as compact JSON text. */
    public static String of(Class<?> answerType) {
        return SCHEMAS.computeIfAbsent(answerType, type -> GENERATOR.generateSchema(type).toString());
    }

    private static com.github.victools.jsonschema.generator.SchemaGeneratorConfig createConfig() {
        SchemaGeneratorConfigBuilder builder = new SchemaGeneratorConfigBuilder(SchemaVersion.DRAFT_2020_12, OptionPreset.PLAIN_JSON)
                .with(new JacksonModule())
                .with(Option.FORBIDDEN_ADDITIONAL_PROPERTIES_BY_DEFAULT);
        builder.forFields().withRequiredCheck(field -> true);
        return builder.build();
    }
}
