package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.CreateActivityRequest;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.TeacherRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * TeacherService – Business logic for Teacher operations (activity creation).
 */
@Service
@RequiredArgsConstructor
public class TeacherService {

    private static final Set<String> VALID_OPTIONS = Set.of("A", "B", "C", "D");

    private final TeacherRepository teacherRepository;
    private final ActivityRepository activityRepository;
    private final ActivityService activityService;
    private final ObjectMapper objectMapper;

    /**
     * POST /teacher/activity
     * Creates a new Learning (quiz) or Challange (doc evidence) activity authored by the logged-in teacher.
     */
    @Transactional
    public ResponseEntity<Map<String, Object>> createActivity(String teacherEmail, CreateActivityRequest request) {
        if (request == null) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Request body is required.");
        }

        Optional<Teacher> teacherOpt = teacherRepository.findByEmail(teacherEmail);
        if (teacherOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, "Teacher account not found.");
        }

        if (AuthHelper.isBlank(request.getType())
                || AuthHelper.isBlank(request.getTitle())
                || AuthHelper.isBlank(request.getDescription())
                || AuthHelper.isBlank(request.getContent())
                || AuthHelper.isBlank(request.getSlug())) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Fields type, title, description, content, and slug are required."
            );
        }

        ActivityType activityType;
        try {
            activityType = ActivityType.valueOf(request.getType().trim());
        } catch (IllegalArgumentException ex) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Invalid activity type. Allowed values: Learning, Challange."
            );
        }

        String slug = request.getSlug().trim();
        if (activityRepository.existsBySlug(slug)) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Activity with this slug already exists.");
        }

        String quizJson = null;
        String evidencesJson = "[]";

        if (activityType == ActivityType.Learning) {
            String quizError = validateQuiz(request.getQuiz());
            if (quizError != null) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, quizError);
            }
            try {
                quizJson = objectMapper.writeValueAsString(request.getQuiz());
            } catch (JsonProcessingException ex) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid quiz JSON structure.");
            }
        } else {
            if (request.getEvidences() != null) {
                String evidenceError = validateChallengeEvidences(request.getEvidences());
                if (evidenceError != null) {
                    return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, evidenceError);
                }
                try {
                    evidencesJson = objectMapper.writeValueAsString(request.getEvidences());
                } catch (JsonProcessingException ex) {
                    return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid evidences JSON structure.");
                }
            }
        }

        Activity activity = Activity.builder()
                .type(activityType)
                .author(teacherOpt.get())
                .title(request.getTitle().trim())
                .description(request.getDescription().trim())
                .content(request.getContent().trim())
                .slug(slug)
                .quiz(quizJson)
                .evidences(evidencesJson)
                .submissions(0)
                .build();

        Activity saved = activityRepository.save(activity);

        Map<String, Object> body = activityService.toFullActivityMap(saved);
        body.put("message", "Activity created successfully");
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    private String validateQuiz(JsonNode quiz) {
        if (quiz == null || quiz.isNull() || !quiz.isObject()) {
            return "Learning activity requires a valid quiz object.";
        }
        if (!quiz.has("title") || quiz.get("title").asText("").isBlank()) {
            return "Quiz title is required.";
        }
        if (quiz.has("duration") && !quiz.get("duration").isNull() && !quiz.get("duration").isNumber()) {
            return "Quiz duration must be a number (minutes).";
        }
        JsonNode questions = quiz.get("questions");
        if (questions == null || !questions.isArray() || questions.isEmpty()) {
            return "Quiz must contain at least one question.";
        }
        for (int i = 0; i < questions.size(); i++) {
            JsonNode q = questions.get(i);
            if (!q.isObject()
                    || isMissingText(q, "title")
                    || isMissingText(q, "A")
                    || isMissingText(q, "B")
                    || isMissingText(q, "C")
                    || isMissingText(q, "D")
                    || isMissingText(q, "ans")) {
                return "Question " + (i + 1) + " must contain title, A, B, C, D, and ans.";
            }
            String ans = q.get("ans").asText().trim().toUpperCase();
            if (!VALID_OPTIONS.contains(ans)) {
                return "Question " + (i + 1) + " ans must be one of A, B, C, or D.";
            }
        }
        return null;
    }

    private String validateChallengeEvidences(List<JsonNode> evidences) {
        for (int i = 0; i < evidences.size(); i++) {
            JsonNode ev = evidences.get(i);
            if (ev == null || !ev.isObject() || isMissingText(ev, "evidence_type") || isMissingText(ev, "evidence")) {
                return "Evidence requirement " + (i + 1) + " must contain evidence_type and evidence.";
            }
            String type = ev.get("evidence_type").asText().trim();
            if (!"doc".equals(type) && !"quiz".equals(type)) {
                return "Evidence requirement " + (i + 1) + " evidence_type must be 'quiz' or 'doc'.";
            }
        }
        return null;
    }

    private boolean isMissingText(JsonNode node, String field) {
        return !node.has(field) || node.get(field).isNull() || node.get(field).asText("").isBlank();
    }
}
