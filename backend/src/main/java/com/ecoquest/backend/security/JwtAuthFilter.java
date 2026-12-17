package com.ecoquest.backend.security;

import com.ecoquest.backend.entity.AdminRole;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * JwtAuthFilter – Spring Security filter for JWT access token validation.
 *
 * Runs once per request (extends OncePerRequestFilter).
 *
 * Process:
 *   1. Read the Authorization header: "Bearer <access_token>"
 *      (falls back to "Authentication" header if Authorization is absent).
 *   2. Validate the JWT signature, expiration, and ensure it is an access token
 *      (contains "email" claim and no refresh-only "jti" ID).
 *   3. Assign the appropriate Spring Security authority:
 *      - ROLE_STUDENT         (when "scholar_no" claim is present)
 *      - ROLE_ADMIN           (when "role" == "admin")
 *      - ROLE_HR              (when "role" == "hr")
 *      - ROLE_STUDENT_MANAGER (when "role" == "student_manager")
 *      - ROLE_TEACHER         (when only "email" claim is present)
 *   4. Store the authenticated principal (email) in the SecurityContext.
 */
@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwtService;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");
        if (authHeader == null) {
            authHeader = request.getHeader("Authentication");
        }

        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        final String token = authHeader.substring(7).trim();
        if (token.isEmpty() || !jwtService.isTokenValid(token)) {
            filterChain.doFilter(request, response);
            return;
        }

        if (SecurityContextHolder.getContext().getAuthentication() != null) {
            filterChain.doFilter(request, response);
            return;
        }

        Claims claims = jwtService.extractAllClaims(token);

        // Reject refresh tokens presented as Bearer access tokens
        String emailClaim = claims.get("email", String.class);
        if (claims.getId() != null || emailClaim == null || emailClaim.isBlank()) {
            filterChain.doFilter(request, response);
            return;
        }

        String grantedRole = resolveRoleAuthority(claims);
        if (grantedRole == null) {
            filterChain.doFilter(request, response);
            return;
        }

        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(
                        emailClaim,
                        null,
                        List.of(new SimpleGrantedAuthority(grantedRole))
                );

        SecurityContextHolder.getContext().setAuthentication(authentication);
        filterChain.doFilter(request, response);
    }

    private String resolveRoleAuthority(Claims claims) {
        String scholarNo = claims.get("scholar_no", String.class);
        String role = claims.get("role", String.class);

        if (scholarNo != null) {
            return "ROLE_STUDENT";
        }
        if (role != null) {
            try {
                AdminRole adminRole = AdminRole.valueOf(role);
                return "ROLE_" + adminRole.name().toUpperCase();
            } catch (IllegalArgumentException ex) {
                return null;
            }
        }
        return "ROLE_TEACHER";
    }
}
