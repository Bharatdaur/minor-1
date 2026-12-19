package com.ecoquest.backend.controller;

import com.ecoquest.backend.dto.AiChatRequest;
import com.ecoquest.backend.service.AiChatService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * AiController – REST endpoint for the EcoGuide AI Learning Assistant.
 *
 * Endpoint:
 *   POST /ai/chat
 */
@RestController
@RequestMapping("/ai")
@RequiredArgsConstructor
public class AiController {

    private final AiChatService aiChatService;

    @PostMapping("/chat")
    public ResponseEntity<Map<String, Object>> chat(
            @RequestBody AiChatRequest request,
            Authentication authentication) {
        return aiChatService.chat(authentication, request);
    }
}
