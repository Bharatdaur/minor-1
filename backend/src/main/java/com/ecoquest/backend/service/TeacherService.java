package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.CreateActivityRequest;
import com.ecoquest.backend.dto.ReviewRequest;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Submission;
import com.ecoquest.backend.entity.SubmissionStatus;
import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.SubmissionRepository;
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

import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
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
    private final SubmissionRepository submissionRepository;
    private final StudentRepository studentRepository;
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

        String tooLong = checkLengths(request);
        if (tooLong != null) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, tooLong);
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

    /** GET /teacher/activities – this teacher's activities, newest first, with the number waiting for review. */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getActivities(String teacherEmail) {
        Map<Long, Long> pending = new HashMap<>();
        submissionRepository.countPendingByAuthor(teacherEmail).forEach(row -> pending.put((Long) row[0], (Long) row[1]));
        List<Map<String, Object>> items = activityRepository.findAllByAuthor(teacherEmail).stream().map(activity -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("activity_id", activity.getActivity_id());
            item.put("slug", activity.getSlug());
            item.put("type", activity.getType().name());
            item.put("title", activity.getTitle());
            item.put("description", activity.getDescription());
            item.put("submissions", activity.getSubmissions());
            item.put("pending", pending.getOrDefault(activity.getActivity_id(), 0L));
            return item;
        }).toList();
        return ResponseEntity.ok(Map.of("activities", items));
    }

    /** GET /teacher/activity/{slug} – one of the teacher's own activities, with right answers and student work. */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getActivity(String teacherEmail, String slug) {
        Optional<Activity> owned = activityRepository.findBySlug(slug).filter(a -> a.getAuthor().getEmail().equals(teacherEmail));
        if (owned.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("activity", activityService.toFullActivityMap(owned.get()));
        body.put("submissions", submissionRepository.findByActivity(owned.get().getActivity_id()).stream().map(this::toSubmissionMap).toList());
        return ResponseEntity.ok(body);
    }

    /** PUT /teacher/activity/{slug} – edits text at any time; the quiz only until the first submission. */
    @Transactional
    public ResponseEntity<Map<String, Object>> updateActivity(String teacherEmail, String slug, CreateActivityRequest request) {
        Optional<Activity> owned = findOwnedForUpdate(teacherEmail, slug);
        if (owned.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }
        if (request == null || AuthHelper.isBlank(request.getTitle()) || AuthHelper.isBlank(request.getDescription())
                || AuthHelper.isBlank(request.getContent())) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Fields title, description, and content are required.");
        }
        String tooLong = checkLengths(request);
        if (tooLong != null) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, tooLong);
        }
        Activity activity = owned.get();
        try {
            if (activity.getType() == ActivityType.Learning && request.getQuiz() != null && !request.getQuiz().isNull()) {
                String quizError = validateQuiz(request.getQuiz());
                if (quizError != null) {
                    return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, quizError);
                }
                boolean changed = !request.getQuiz().path("questions").equals(objectMapper.readTree(activity.getQuiz()).path("questions"));
                if (changed && submissionRepository.existsForActivity(activity.getActivity_id())) {
                    return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Questions cannot change after students have submitted.");
                }
                activity.setQuiz(objectMapper.writeValueAsString(request.getQuiz()));
            }
            if (activity.getType() == ActivityType.Challange && request.getEvidences() != null) {
                String evidenceError = validateChallengeEvidences(request.getEvidences());
                if (evidenceError != null) {
                    return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, evidenceError);
                }
                activity.setEvidences(objectMapper.writeValueAsString(request.getEvidences()));
            }
        } catch (JsonProcessingException ex) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid quiz or evidences JSON structure.");
        }
        activity.setTitle(request.getTitle().trim());
        activity.setDescription(request.getDescription().trim());
        activity.setContent(request.getContent().trim());

        Map<String, Object> body = activityService.toFullActivityMap(activity);
        body.put("message", "Activity updated successfully");
        return ResponseEntity.ok(body);
    }

    /** DELETE /teacher/activity/{slug} – only while nobody has submitted, so no student loses work. */
    @Transactional
    public ResponseEntity<Map<String, Object>> deleteActivity(String teacherEmail, String slug) {
        Optional<Activity> owned = findOwnedForUpdate(teacherEmail, slug);
        if (owned.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }
        Activity activity = owned.get();
        if (activity.getSubmissions() > 0 || submissionRepository.existsForActivity(activity.getActivity_id())) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "An activity with submissions cannot be deleted.");
        }
        activityRepository.delete(activity);
        return ResponseEntity.ok(Map.of("message", "Activity deleted successfully"));
    }

    /** PATCH /teacher/submission/{id} – approves or rejects a challenge. Points are added only here, and only once. */
    @Transactional
    public ResponseEntity<Map<String, Object>> reviewSubmission(String teacherEmail, Long submissionId, ReviewRequest request) {
        SubmissionStatus decision = request == null ? null : request.getStatus();
        if (decision == null || decision == SubmissionStatus.pending) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Status must be 'approved' or 'rejected'.");
        }
        String feedback = AuthHelper.isBlank(request.getFeedback()) ? null : request.getFeedback().trim();
        if (decision == SubmissionStatus.rejected && feedback == null) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Feedback is required when rejecting a submission.");
        }
        if (feedback != null && feedback.length() > 1000) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Feedback must be at most 1000 characters.");
        }
        Optional<Submission> found = submissionRepository.findForReview(submissionId)
                .filter(s -> s.getActivity().getAuthor().getEmail().equals(teacherEmail));
        if (found.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Submission not found.");
        }
        Submission submission = found.get();
        if (submission.getStatus() != SubmissionStatus.pending) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "This submission has already been reviewed.");
        }
        int points = decision == SubmissionStatus.approved ? QuizScorer.CHALLENGE_POINTS : 0;
        submission.setStatus(decision);
        submission.setFeedback(feedback);
        submission.setPointsAwarded(points);
        submission.setReviewedAt(Instant.now());
        Map<String, Object> body = toSubmissionMap(submission);
        if (decision == SubmissionStatus.approved) {
            studentRepository.award(submission.getStudent().getEmail(), points);
        }
        return ResponseEntity.ok(body);
    }

    private Optional<Activity> findOwnedForUpdate(String teacherEmail, String slug) {
        return activityRepository.findBySlugForUpdate(slug).filter(a -> a.getAuthor().getEmail().equals(teacherEmail));
    }

    private Map<String, Object> toSubmissionMap(Submission submission) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("submission_id", submission.getSubmissionId());
        item.put("student_name", submission.getStudent().getName());
        item.put("scholar_no", submission.getStudent().getScholar_no());
        item.put("evidence_type", submission.getEvidenceType());
        try {
            item.put("evidence", objectMapper.readTree(submission.getEvidence()));
        } catch (JsonProcessingException ex) {
            item.put("evidence", null);
        }
        item.put("correct", submission.getCorrect());
        item.put("status", submission.getStatus().name());
        item.put("feedback", submission.getFeedback());
        item.put("points_awarded", submission.getPointsAwarded());
        item.put("submitted_at", submission.getSubmittedAt());
        return item;
    }

    private String checkLengths(CreateActivityRequest request) {
        if (request.getTitle().trim().length() > 200) {
            return "Title must be at most 200 characters.";
        }
        return request.getSlug() != null && request.getSlug().trim().length() > 200 ? "Slug must be at most 200 characters." : null;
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
