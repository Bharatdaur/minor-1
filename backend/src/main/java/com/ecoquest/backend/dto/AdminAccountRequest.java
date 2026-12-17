package com.ecoquest.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * AdminAccountRequest – DTO for POST/PUT /admin/create-admin.
 * Accepts both lowercase and capitalized property names per technical docs.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AdminAccountRequest {
    @JsonAlias({"Email"})
    private String email;

    @JsonAlias({"Name"})
    private String name;

    @JsonAlias({"Password"})
    private String password;

    @JsonAlias({"Role"})
    private String role;
}
