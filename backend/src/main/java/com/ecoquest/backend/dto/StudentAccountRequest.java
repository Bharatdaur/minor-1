package com.ecoquest.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * StudentAccountRequest – DTO for POST/PUT /admin/create-student.
 * Accepts both lowercase and capitalized property names per technical docs.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class StudentAccountRequest {
    @JsonAlias({"Email"})
    private String email;

    @JsonAlias({"Name"})
    private String name;

    @JsonAlias({"Password"})
    private String password;

    @JsonAlias({"Scholar_no", "scholarNo"})
    private String scholar_no;

    private Integer ecopoints;
    private Integer streak;
}
