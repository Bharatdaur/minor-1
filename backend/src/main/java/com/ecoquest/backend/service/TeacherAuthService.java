package com.ecoquest.backend.service;

import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.TeacherRepository;
import com.ecoquest.backend.security.AuthCookieManager;
import com.ecoquest.backend.security.AuthHelper;
import com.ecoquest.backend.security.JwtService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * TeacherAuthService – Authentication service for Teacher accounts.
 *
 * Handles:
 *   - POST /teacher/login
 *   - GET  /teacher/refresh
 */
@Service
@RequiredArgsConstructor
public class TeacherAuthService {

    private final TeacherRepository teacherRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthCookieManager authCookieManager;

    /**
     * Authenticates a teacher and issues an access token + HTTP-only refresh cookie.
     */
    public ResponseEntity<Map<String, Object>> login(
            String email, String rawPassword, HttpServletResponse response) {

        if (AuthHelper.isBlank(email) || AuthHelper.isBlank(rawPassword)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email and password are required.");
        }

        Optional<Teacher> teacherOpt = teacherRepository.findByEmail(email);
        if (teacherOpt.isEmpty() || !passwordEncoder.matches(rawPassword, teacherOpt.get().getPassword())) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        String accessToken = jwtService.generateTeacherAccessToken(email);
        String refreshToken = jwtService.generateRefreshToken(email);

        authCookieManager.setRefreshCookie(response, refreshToken);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Login Successful");
        body.put("access_token", accessToken);
        return ResponseEntity.ok(body);
    }

    /**
     * Validates the refresh_token cookie, rotates it, and issues a new access token.
     */
    public ResponseEntity<Map<String, Object>> refresh(
            HttpServletRequest request, HttpServletResponse response) {

        String refreshToken = AuthHelper.extractRefreshCookie(request);
        if (refreshToken == null) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Refresh token not found.");
        }

        if (!jwtService.isTokenValid(refreshToken)) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token.");
        }

        String email = jwtService.extractEmail(refreshToken);
        Optional<Teacher> teacherOpt = teacherRepository.findByEmail(email);
        if (teacherOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Teacher account not found.");
        }

        String newAccessToken = jwtService.generateTeacherAccessToken(email);
        String newRefreshToken = jwtService.generateRefreshToken(email);

        authCookieManager.setRefreshCookie(response, newRefreshToken);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Login Successful");
        body.put("access_token", newAccessToken);
        return ResponseEntity.ok(body);
    }
}
