package com.mirro.api.system;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ConfigResDto {

    private Boolean evalHooks;
    /** The provider AI_PROVIDER asks for, for example claude, ollama or stub. */
    private String aiProvider;
}
