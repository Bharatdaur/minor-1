package com.ecoquest.backend.service;

import com.ecoquest.backend.entity.AccountType;
import com.ecoquest.backend.entity.Admin;
import com.ecoquest.backend.repository.AdminRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.ecoquest.backend.security.JwtService;
import com.ecoquest.backend.security.SessionService;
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
 * AdminAuthService – Authentication service for Admin accounts.
 *
 * Handles:
 *   - POST /admin/login
 *   - GET  /admin/refresh
 */
@Service
@RequiredArgsConstructor
public class AdminAuthService {

    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final SessionService sessionService;

    /**
     * Authenticates an admin and issues an access token (with role claim) + HTTP-only refresh cookie.
     */
    public ResponseEntity<Map<String, Object>> login(
            String email, String rawPassword, HttpServletResponse response) {

        if (AuthHelper.isBlank(email) || AuthHelper.isBlank(rawPassword)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email and password are required.");
        }

        Optional<Admin> adminOpt = adminRepository.findByEmail(email);
        if (adminOpt.isEmpty() || !passwordEncoder.matches(rawPassword, adminOpt.get().getPassword())) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        Admin admin = adminOpt.get();
        String role = admin.getRole().name();
        String accessToken = jwtService.generateAdminAccessToken(email, role);

        sessionService.start(AccountType.admin, email, response);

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

        String email = sessionService.renew(AccountType.admin, request, response);
        Optional<Admin> adminOpt = adminRepository.findByEmail(email);
        if (adminOpt.isEmpty()) {
            sessionService.end(request, response);
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Admin account not found.");
        }

        Admin admin = adminOpt.get();
        String role = admin.getRole().name();
        String newAccessToken = jwtService.generateAdminAccessToken(email, role);


        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Login Successful");
        body.put("access_token", newAccessToken);
        return ResponseEntity.ok(body);
    }
}
