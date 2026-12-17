package com.ecoquest.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * LoginResponse – Shared DTO for all three login and refresh responses.
 *
 * Used by:
 *   POST /student/login      → response body
 *   GET  /student/refresh    → response body
 *   POST /teacher/login      → response body
 *   GET  /teacher/refresh    → response body
 *   POST /admin/login        → response body
 *   GET  /admin/refresh      → response body
 *
 * Success response body (JSON):
 * {
 *   "message": "Login Successful",
 *   "access_token": "string"
 * }
 *
 * The refresh_token is returned as an HTTP-only cookie (not in the body).
 *
 * Error response body (JSON):
 * {
 *   "error": "string"
 * }
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoginResponse {
    private String message;
    private String access_token;
    private String error;
}
