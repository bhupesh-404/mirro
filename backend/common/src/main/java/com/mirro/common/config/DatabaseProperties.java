package com.mirro.common.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** PostgreSQL connection, shared by the R2DBC pool and the dedicated LISTEN connection. */
@Validated
@ConfigurationProperties("mirro.database")
public record DatabaseProperties(
        @NotBlank String host,
        @NotNull Integer port,
        @NotBlank String name,
        @NotBlank String user,
        String password) {

    @Override
    public String toString() {
        return "DatabaseProperties[host=" + host + ", port=" + port + ", name=" + name + ", user=" + user + "]";
    }
}
