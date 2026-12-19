package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.AiChatRequest.ChatTurn;
import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Optional;

/**
 * GeminiClient – Thin HTTP client for the Google Gemini generateContent REST API.
 *
 * Uses the x-goog-api-key header so the API key never appears in URLs or logs.
 * Returns Optional.empty() when GEMINI_API_KEY is unset or the upstream call fails,
 * allowing AiChatService to fall back cleanly to curated application logic.
 */
@Component
@Slf4j
public class GeminiClient {

    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(20);

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String apiKey;
    private final String model;
    private final String apiUrl;

    public GeminiClient(
            ObjectMapper objectMapper,
            @Value("${gemini.api-key:}") String apiKey,
            @Value("${gemini.model:gemini-3.5-flash-lite}") String model,
            @Value("${gemini.api-url:https://generativelanguage.googleapis.com/v1beta/models}") String apiUrl) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = AuthHelper.isBlank(model) ? "gemini-3.5-flash-lite" : model.trim();
        this.apiUrl = AuthHelper.isBlank(apiUrl)
                ? "https://generativelanguage.googleapis.com/v1beta/models"
                : apiUrl.trim().replaceAll("/+$", "");
    }

    public boolean isConfigured() {
        return !AuthHelper.isBlank(apiKey);
    }

    public Optional<String> generateReply(
            String systemInstruction,
            List<ChatTurn> history,
            String userMessage) {

        if (!isConfigured()) {
            return Optional.empty();
        }

        try {
            String endpoint = apiUrl + "/" + model + ":generateContent";
            String payload = buildRequestJson(systemInstruction, history, userMessage);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(REQUEST_TIMEOUT)
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("GeminiClient: upstream returned HTTP {}", response.statusCode());
                return Optional.empty();
            }

            return extractReplyText(response.body());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("GeminiClient: request interrupted");
            return Optional.empty();
        } catch (Exception ex) {
            log.warn("GeminiClient: request failed: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    private String buildRequestJson(String systemInstruction, List<ChatTurn> history, String userMessage)
            throws Exception {
        ObjectNode root = objectMapper.createObjectNode();

        ObjectNode sys = root.putObject("systemInstruction");
        sys.putArray("parts").addObject().put("text", systemInstruction);

        ArrayNode contents = root.putArray("contents");
        if (history != null) {
            for (ChatTurn turn : history) {
                String role = "model".equalsIgnoreCase(turn.getRole()) ? "model" : "user";
                ObjectNode msg = contents.addObject();
                msg.put("role", role);
                msg.putArray("parts").addObject().put("text", turn.getText());
            }
        }

        ObjectNode current = contents.addObject();
        current.put("role", "user");
        current.putArray("parts").addObject().put("text", userMessage);

        ObjectNode config = root.putObject("generationConfig");
        config.put("temperature", 0.4);
        config.put("maxOutputTokens", 500);

        return objectMapper.writeValueAsString(root);
    }

    private Optional<String> extractReplyText(String responseBody) {
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            JsonNode parts = root.path("candidates").path(0).path("content").path("parts");
            if (!parts.isArray()) {
                return Optional.empty();
            }
            StringBuilder text = new StringBuilder();
            for (JsonNode part : parts) {
                String chunk = part.path("text").asText("");
                if (!chunk.isBlank()) {
                    if (!text.isEmpty()) {
                        text.append("\n");
                    }
                    text.append(chunk.trim());
                }
            }
            return text.isEmpty() ? Optional.empty() : Optional.of(text.toString());
        } catch (Exception ex) {
            log.warn("GeminiClient: failed to parse Gemini response");
            return Optional.empty();
        }
    }
}
