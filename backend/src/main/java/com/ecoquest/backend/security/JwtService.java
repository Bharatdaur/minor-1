package com.ecoquest.backend.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.UUID;

/**
 * JwtService – JWT token generation and validation.
 *
 * Responsibilities:
 *   1. Generate access tokens (expiry: 15 minutes) for Student, Teacher, Admin.
 *   2. Generate refresh tokens (expiry: 7 days) – opaque UUIDs stored as JWT.
 *   3. Validate and parse tokens.
 *   4. Extract claims (email, scholar_no, role) from tokens.
 *
 * Token configuration (from application.properties):
 *   jwt.secret                   – Base64-encoded HMAC-SHA256 secret key
 *   jwt.access-token-expiration  – 900000 ms (15 minutes)
 *   jwt.refresh-token-expiration – 604800000 ms (7 days)
 *
 * JWT Payloads per account type (exactly as specified):
 *   Student:  { "email": "...", "scholar_no": "..." }
 *   Teacher:  { "email": "..." }
 *   Admin:    { "email": "...", "role": "..." }
 */
@Component
public class JwtService {

    private final SecretKey secretKey;
    private final long accessTokenExpiration;
    private final long refreshTokenExpiration;

    public JwtService(
            @Value("${jwt.secret}") String secret,
            @Value("${jwt.access-token-expiration}") long accessTokenExpiration,
            @Value("${jwt.refresh-token-expiration}") long refreshTokenExpiration) {

        // Decode the Base64 secret and build the HMAC-SHA key
        byte[] keyBytes = Base64.getDecoder().decode(secret);
        this.secretKey = Keys.hmacShaKeyFor(keyBytes);
        this.accessTokenExpiration = accessTokenExpiration;
        this.refreshTokenExpiration = refreshTokenExpiration;
    }

    // ==================== ACCESS TOKEN GENERATION ====================

    /**
     * Generate a Student access token.
     * Payload: { "email": "...", "scholar_no": "..." }
     * Expiry: 15 minutes
     */
    public String generateStudentAccessToken(String email, String scholarNo) {
        return buildToken(
                Map.of("email", email, "scholar_no", scholarNo),
                email,
                accessTokenExpiration
        );
    }

    /**
     * Generate a Teacher access token.
     * Payload: { "email": "..." }
     * Expiry: 15 minutes
     */
    public String generateTeacherAccessToken(String email) {
        return buildToken(
                Map.of("email", email),
                email,
                accessTokenExpiration
        );
    }

    /**
     * Generate an Admin access token.
     * Payload: { "email": "...", "role": "..." }
     * Expiry: 15 minutes
     */
    public String generateAdminAccessToken(String email, String role) {
        return buildToken(
                Map.of("email", email, "role", role),
                email,
                accessTokenExpiration
        );
    }

    // ==================== REFRESH TOKEN GENERATION ====================

    /**
     * Generate a refresh token.
     * Uses a UUID as the JWT ID (jti) for uniqueness and rotation tracking.
     * Expiry: 7 days.
     *
     * The same method is used for all three account types;
     * the subject is the account email.
     */
    public String generateRefreshToken(String email) {
        return Jwts.builder()
                .id(UUID.randomUUID().toString())   // unique token ID for rotation
                .subject(email)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + refreshTokenExpiration))
                .signWith(secretKey)
                .compact();
    }

    // ==================== TOKEN VALIDATION & PARSING ====================

    /**
     * Validate a JWT token (access or refresh).
     * Returns true if the token is valid, unexpired, and correctly signed.
     */
    public boolean isTokenValid(String token) {
        try {
            parseClaims(token);
            return true;
        } catch (JwtException | IllegalArgumentException e) {
            return false;
        }
    }

    /**
     * Extract the subject (email) from a token.
     */
    public String extractEmail(String token) {
        return parseClaims(token).getSubject();
    }

    /**
     * Extract a named claim from a token.
     */
    public String extractClaim(String token, String claimName) {
        return parseClaims(token).get(claimName, String.class);
    }

    /**
     * Extract all claims from a token.
     */
    public Claims extractAllClaims(String token) {
        return parseClaims(token);
    }

    // ==================== PRIVATE HELPERS ====================

    private String buildToken(Map<String, Object> extraClaims, String subject, long expiration) {
        return Jwts.builder()
                .claims(extraClaims)
                .subject(subject)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + expiration))
                .signWith(secretKey)
                .compact();
    }

    private Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
