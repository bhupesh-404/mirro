package com.mirro.api.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class SignupRequestDto {

    @NotBlank
    @Email
    private String email;
    @NotBlank
    @Size(max = 100)
    private String name;
    @NotBlank
    @Size(min = 8, max = 200, message = "must be at least 8 characters")
    private String password;
}
