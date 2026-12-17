package com.ecoquest.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * TeacherAccountRequest – DTO for POST/PUT /admin/create-teacher.
 * Accepts both lowercase and capitalized property names per technical docs.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TeacherAccountRequest {
    @JsonAlias({"Email"})
    private String email;

    @JsonAlias({"Name"})
    private String name;

    @JsonAlias({"Password"})
    private String password;
}
