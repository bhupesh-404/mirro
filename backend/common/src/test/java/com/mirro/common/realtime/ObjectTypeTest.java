package com.mirro.common.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class ObjectTypeTest {

    /** The web client and the realtime engine compare themselves with the same file. */
    @Test
    void hasTheSameShapesAsTheContract() {
        var contract = JsonMapper.builder().build().readTree(Path.of("../../contracts/shape-defaults.json"));

        assertThat(Arrays.stream(ObjectType.values()).map(ObjectType::value)).containsExactlyInAnyOrderElementsOf(contract.propertyNames());
    }
}
