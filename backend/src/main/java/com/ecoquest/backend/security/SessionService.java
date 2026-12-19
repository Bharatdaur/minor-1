package com.ecoquest.backend.security;

import com.ecoquest.backend.entity.AccountType;
import com.ecoquest.backend.entity.RefreshToken;
import com.ecoquest.backend.repository.RefreshTokenRepository;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * SessionService – Issues, rotates and ends refresh-token sessions.
 *
 * A refresh token works only while its record exists, only for the kind of account it was issued to,
 * and only once (plus a short grace period for a second tab or a lost reply).
 */
@Service
@RequiredArgsConstructor
public class SessionService {

    private static final Duration GRACE = Duration.ofSeconds(60);
    private static final String INVALID = "Invalid or expired refresh token.";

    private final RefreshTokenRepository refreshTokenRepository;
    private final JwtService jwtService;
    private final AuthCookieManager authCookieManager;

    /** Starts a session after a successful login. */
    @Transactional
    public void start(AccountType type, String email, HttpServletResponse response) {
        refreshTokenRepository.deleteExpired(Instant.now());
        issue(type, email, UUID.randomUUID().toString(), response);
    }

    /** Exchanges the refresh cookie for a new one and returns the account's email. */
    @Transactional(noRollbackFor = SessionException.class)
    public String renew(AccountType type, HttpServletRequest request, HttpServletResponse response) {
        String cookie = AuthHelper.extractRefreshCookie(request);
        if (cookie == null) {
            throw new SessionException("Refresh token not found.");
        }
        Claims claims = jwtService.isTokenValid(cookie) ? jwtService.extractAllClaims(cookie) : null;
        if (claims == null || claims.getId() == null) {
            throw new SessionException(INVALID);
        }
        Instant now = Instant.now();
        RefreshToken token = refreshTokenRepository.findForUse(claims.getId())
                .filter(found -> found.getAccountType() == type && found.getExpiresAt().isAfter(now))
                .orElseThrow(() -> new SessionException(INVALID));

        if (token.getUsedAt() == null) {
            token.setUsedAt(now);
        } else if (token.getUsedAt().isBefore(now.minus(GRACE))) {
            // An old token coming back suggests a stolen cookie, so the whole session ends.
            refreshTokenRepository.deleteFamily(token.getFamily());
            throw new SessionException(INVALID);
        }
        issue(type, token.getEmail(), token.getFamily(), response);
        return token.getEmail();
    }

    /** Logs out: ends the session on the server and removes the cookie. Safe to call without a session. */
    @Transactional
    public void end(HttpServletRequest request, HttpServletResponse response) {
        String cookie = AuthHelper.extractRefreshCookie(request);
        if (cookie != null && jwtService.isTokenValid(cookie)) {
            String id = jwtService.extractAllClaims(cookie).getId();
            if (id != null) {
                refreshTokenRepository.findForUse(id).ifPresent(token -> refreshTokenRepository.deleteFamily(token.getFamily()));
            }
        }
        authCookieManager.clearRefreshCookie(response);
    }

    /** Ends every session of an account, for example after its password changes. */
    @Transactional
    public void endAll(AccountType type, String email) {
        refreshTokenRepository.deleteAccount(type, email);
    }

    private void issue(AccountType type, String email, String family, HttpServletResponse response) {
        String id = UUID.randomUUID().toString();
        String token = jwtService.generateRefreshToken(email, id);
        refreshTokenRepository.save(RefreshToken.builder()
                .tokenId(id)
                .family(family)
                .accountType(type)
                .email(email)
                .expiresAt(jwtService.extractAllClaims(token).getExpiration().toInstant())
                .build());
        authCookieManager.setRefreshCookie(response, token);
    }
}
