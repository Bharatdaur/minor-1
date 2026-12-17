package com.ecoquest.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * ActivitySubmitRequest – DTO for POST /student/activity-submit/<activity_slug>.
 *
 * Supports both:
 *   - "quiz": evidence is an ordered JSON array of answer letters (e.g. ["A", "C", "D"])
 *   - "doc" : evidence is a string (e.g. file URL or document reference)
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ActivitySubmitRequest {
    private String evidence_type;
    private Object evidence;
}
