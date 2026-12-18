package com.ecoquest.backend.security;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * AuthCookieManager – Issues HTTP-only refresh_token cookies with environment-aware
 * Secure and SameSite attributes (Lax on local HTTP, None+Secure on Render HTTPS).
 */
@Component
public class AuthCookieManager {

    private static final Duration REFRESH_COOKIE_MAX_AGE = Duration.ofDays(7);

    private final boolean secure;
    private final String sameSite;

    public AuthCookieManager(
            @Value("${app.cookie.secure:false}") boolean secure,
            @Value("${app.cookie.same-site:Lax}") String sameSite) {
        this.secure = secure;
        this.sameSite = sameSite;
    }

    public void setRefreshCookie(HttpServletResponse response, String token) {
        write(response, token, REFRESH_COOKIE_MAX_AGE);
    }

    public void clearRefreshCookie(HttpServletResponse response) {
        write(response, "", Duration.ZERO);
    }

    private void write(HttpServletResponse response, String token, Duration maxAge) {
        ResponseCookie cookie = ResponseCookie.from(AuthHelper.REFRESH_COOKIE_NAME, token)
                .httpOnly(true)
                .secure(secure)
                .sameSite(sameSite)
                .path("/")
                .maxAge(maxAge)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }
}
