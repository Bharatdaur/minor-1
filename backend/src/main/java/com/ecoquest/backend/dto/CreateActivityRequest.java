package com.ecoquest.backend.dto;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * CreateActivityRequest – DTO for POST /teacher/activity.
 *
 * Exact fields as specified in the technical plan:
 *   type, author (optional, derived from token), title, description,
 *   content, slug, quiz (for Learning), evidences (for Challange).
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CreateActivityRequest {
    private String type;
    private String author;
    private String title;
    private String description;
    private String content;
    private String slug;
    private JsonNode quiz;
    private List<JsonNode> evidences;
}
