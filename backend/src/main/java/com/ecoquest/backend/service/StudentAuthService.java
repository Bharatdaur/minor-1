package com.ecoquest.backend.service;

import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.repository.StudentRepository;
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
 * StudentAuthService – Authentication service for Student accounts.
 *
 * Handles:
 *   - POST /student/login
 *   - GET  /student/refresh
 */
@Service
@RequiredArgsConstructor
public class StudentAuthService {

    private final StudentRepository studentRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthCookieManager authCookieManager;

    /**
     * Authenticates a student and issues an access token + HTTP-only refresh cookie.
     */
    public ResponseEntity<Map<String, Object>> login(
            String email, String rawPassword, HttpServletResponse response) {

        if (AuthHelper.isBlank(email) || AuthHelper.isBlank(rawPassword)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email and password are required.");
        }

        Optional<Student> studentOpt = studentRepository.findByEmail(email);
        if (studentOpt.isEmpty() || !passwordEncoder.matches(rawPassword, studentOpt.get().getPassword())) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        Student student = studentOpt.get();
        String accessToken = jwtService.generateStudentAccessToken(email, student.getScholar_no());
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
        Optional<Student> studentOpt = studentRepository.findByEmail(email);
        if (studentOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Student account not found.");
        }

        Student student = studentOpt.get();
        String newAccessToken = jwtService.generateStudentAccessToken(email, student.getScholar_no());
        String newRefreshToken = jwtService.generateRefreshToken(email);

        authCookieManager.setRefreshCookie(response, newRefreshToken);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Login Successful");
        body.put("access_token", newAccessToken);
        return ResponseEntity.ok(body);
    }
}
