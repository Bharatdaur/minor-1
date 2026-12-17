package com.ecoquest.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * LoginRequest – Shared DTO for all three login endpoints.
 *
 * Used by:
 *   POST /student/login
 *   POST /teacher/login
 *   POST /admin/login
 *
 * Request body (JSON):
 * {
 *   "email": "string",
 *   "password": "string"
 * }
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoginRequest {
    private String email;
    private String password;
}
