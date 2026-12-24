package com.mirro.common.persistence;

import io.r2dbc.postgresql.codec.Json;
import org.springframework.core.convert.converter.Converter;
import org.springframework.data.convert.ReadingConverter;
import org.springframework.data.convert.WritingConverter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Maps {@code jsonb} columns, which the Postgres driver hands over as {@link Json}, to Jackson trees. */
final class JsonConverters {

    private JsonConverters() {
    }

    @WritingConverter
    static final class ToColumn implements Converter<JsonNode, Json> {

        private final JsonMapper jsonMapper;

        ToColumn(JsonMapper jsonMapper) {
            this.jsonMapper = jsonMapper;
        }

        @Override
        public Json convert(JsonNode source) {
            return Json.of(jsonMapper.writeValueAsString(source));
        }
    }

    @ReadingConverter
    static final class FromColumn implements Converter<Json, JsonNode> {

        private final JsonMapper jsonMapper;

        FromColumn(JsonMapper jsonMapper) {
            this.jsonMapper = jsonMapper;
        }

        @Override
        public JsonNode convert(Json source) {
            return jsonMapper.readTree(source.asString());
        }
    }
}
