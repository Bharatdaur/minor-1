package com.ecoquest.backend.controller;

import com.ecoquest.backend.security.SessionService;
import com.ecoquest.backend.service.LeaderboardService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Endpoints shared by every kind of account. */
@RestController
@RequiredArgsConstructor
public class SessionController {

    private final SessionService sessionService;
    private final LeaderboardService leaderboardService;

    /**
     * POST /logout – ends the session and removes the cookie.
     * Browsers send an Origin with every POST, and CORS refuses origins that are not ours,
     * so another website cannot log somebody out.
     */
    @PostMapping("/logout")
    public ResponseEntity<Map<String, Object>> logout(HttpServletRequest request, HttpServletResponse response) {
        sessionService.end(request, response);
        return ResponseEntity.ok(Map.of("message", "Logged out"));
    }

    /** GET /leaderboard – for any logged-in account. */
    @GetMapping("/leaderboard")
    public ResponseEntity<Map<String, Object>> leaderboard(Authentication authentication) {
        return leaderboardService.getLeaderboard(authentication);
    }
}
