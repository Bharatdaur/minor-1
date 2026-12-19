package com.ecoquest.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * AiChatRequest – Request payload for POST /ai/chat.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AiChatRequest {

    private String message;
    private String activity_slug;
    private List<ChatTurn> history;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatTurn {
        private String role;
        private String text;
    }
}
