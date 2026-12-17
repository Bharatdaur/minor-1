package com.ecoquest.backend.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * AuthHelper – Shared utilities for authentication services.
 *
 * Centralizes refresh-token cookie extraction and standard JSON error responses
 * across Student, Teacher, and Admin authentication flows.
 */
public final class AuthHelper {

    public static final String REFRESH_COOKIE_NAME = "refresh_token";

    private AuthHelper() {
    }

    /**
     * Reads the refresh_token value from incoming request cookies.
     */
    public static String extractRefreshCookie(HttpServletRequest request) {
        if (request.getCookies() == null) {
            return null;
        }
        return Arrays.stream(request.getCookies())
                .filter(c -> REFRESH_COOKIE_NAME.equals(c.getName()))
                .map(Cookie::getValue)
                .findFirst()
                .orElse(null);
    }

    /**
     * Builds a standardized JSON error response: { "error": "..." }.
     */
    public static ResponseEntity<Map<String, Object>> errorResponse(HttpStatus status, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", message);
        return ResponseEntity.status(status).body(body);
    }

    /**
     * Returns true if the given string is null or blank.
     */
    public static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
