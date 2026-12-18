package com.ecoquest.backend.dto;

import com.ecoquest.backend.entity.SubmissionStatus;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** ReviewRequest – DTO for PATCH /teacher/submission/{id}. Feedback is required for a rejection. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ReviewRequest {
    private SubmissionStatus status;
    private String feedback;
}
