package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.ActivitySubmitRequest;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Submission;
import com.ecoquest.backend.entity.SubmissionStatus;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.SubmissionRepository;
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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * StudentService – Business logic for Student profile and activity submission.
 */
@Service
@RequiredArgsConstructor
public class StudentService {

    private static final int MAX_PROOF_LENGTH = 2000;
    private static final Set<String> OPTIONS = Set.of("A", "B", "C", "D");

    private final StudentRepository studentRepository;
    private final ActivityRepository activityRepository;
    private final SubmissionRepository submissionRepository;
    private final QuizScorer quizScorer;
    private final ObjectMapper objectMapper;

    /**
     * GET /student/profile
     * Returns all stored profile fields for the logged-in student (excluding password).
     */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getProfile(String email) {
        Optional<Student> studentOpt = studentRepository.findByEmail(email);
        if (studentOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Student not found.");
        }

        Student student = studentOpt.get();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("email", student.getEmail());
        body.put("name", student.getName());
        body.put("scholar_no", student.getScholar_no());
        body.put("ecopoints", student.getEcopoints());
        body.put("streak", student.getStreak());
        return ResponseEntity.ok(body);
    }

    /**
     * GET /student/submissions
     * Everything the student has submitted, newest first, with the teacher's decision.
     */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getSubmissions(String email) {
        List<Map<String, Object>> items = submissionRepository.findByStudent(email).stream().map(submission -> {
            Activity activity = submission.getActivity();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("submission_id", submission.getSubmissionId());
            item.put("slug", activity.getSlug());
            item.put("title", activity.getTitle());
            item.put("type", activity.getType().name());
            item.put("status", submission.getStatus().name());
            item.put("feedback", submission.getFeedback());
            item.put("points_awarded", submission.getPointsAwarded());
            item.put("submitted_at", submission.getSubmittedAt());
            return item;
        }).toList();
        return ResponseEntity.ok(Map.of("submissions", items));
    }

    /**
     * POST /student/activity-submit/<activity_slug>
     * A quiz is marked and rewarded at once. A challenge waits for its teacher and earns nothing yet.
     * Each activity counts once, but a rejected challenge can be sent again.
     */
    @Transactional
    public ResponseEntity<Map<String, Object>> submitActivity(
            String studentEmail, String slug, ActivitySubmitRequest request) {

        if (request == null || AuthHelper.isBlank(request.getEvidence_type()) || request.getEvidence() == null) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Fields evidence_type and evidence are required.");
        }
        String evidenceType = request.getEvidence_type().trim();
        if (!"quiz".equals(evidenceType) && !"doc".equals(evidenceType)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid evidence_type. Must be 'quiz' or 'doc'.");
        }

        Optional<Student> studentOpt = studentRepository.findByEmail(studentEmail);
        if (studentOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Student not found.");
        }
        Optional<Activity> activityOpt = activityRepository.findBySlugForUpdate(slug);
        if (activityOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }
        Activity activity = activityOpt.get();

        if (activity.getType() == ActivityType.Learning && !"quiz".equals(evidenceType)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Learning activity requires evidence_type 'quiz'.");
        }
        if (activity.getType() == ActivityType.Challange && !"doc".equals(evidenceType)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Challange activity requires evidence_type 'doc'.");
        }

        Optional<Submission> earlier = submissionRepository.findOne(activity.getActivity_id(), studentEmail);
        if (earlier.isPresent() && earlier.get().getStatus() != SubmissionStatus.rejected) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Activity already submitted by this student.");
        }

        Object evidence;
        Integer correct = null;
        int questions = 0;
        int points = 0;
        boolean isQuiz = "quiz".equals(evidenceType);
        if (isQuiz) {
            List<String> answers = extractAnswerList(request.getEvidence());
            if (answers == null || answers.isEmpty()) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Quiz submission evidence must be a non-empty array of answers.");
            }
            List<String> key = quizScorer.key(activity.getQuiz());
            questions = key.size();
            if (questions > 0 && answers.size() != questions) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Submitted answers count does not match quiz questions.");
            }
            if (!OPTIONS.containsAll(answers)) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Answers must be A, B, C, or D.");
            }
            correct = quizScorer.countCorrect(key, answers);
            points = quizScorer.points(correct, questions);
            evidence = answers;
        } else {
            if (!(request.getEvidence() instanceof String proof) || proof.isBlank()) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Document submission evidence must be a non-empty string.");
            }
            if (proof.trim().length() > MAX_PROOF_LENGTH) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Evidence must be at most " + MAX_PROOF_LENGTH + " characters.");
            }
            evidence = proof.trim();
        }

        Instant now = Instant.now();
        Submission submission = earlier.orElseGet(() -> Submission.builder().activity(activity).student(studentOpt.get()).build());
        submission.setEvidenceType(evidenceType);
        submission.setEvidence(objectMapper.valueToTree(evidence).toString());
        submission.setStatus(isQuiz ? SubmissionStatus.approved : SubmissionStatus.pending);
        submission.setCorrect(correct);
        submission.setPointsAwarded(points);
        submission.setFeedback(null);
        submission.setSubmittedAt(now);
        submission.setReviewedAt(isQuiz ? now : null);
        if (earlier.isEmpty()) {
            activity.setSubmissions(activity.getSubmissions() + 1);
        }
        submissionRepository.save(submission);
        if (isQuiz) {
            studentRepository.award(studentEmail, points);
        }

        Student student = studentRepository.findByEmail(studentEmail).orElseThrow();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Activity submitted successfully");
        body.put("status", isQuiz ? SubmissionStatus.approved.name() : SubmissionStatus.pending.name());
        body.put("points_awarded", points);
        body.put("correct", correct);
        body.put("questions", isQuiz ? questions : null);
        body.put("ecopoints", student.getEcopoints());
        body.put("streak", student.getStreak());
        return ResponseEntity.ok(body);
    }

    private List<String> extractAnswerList(Object evidence) {
        if (evidence instanceof List<?> rawList) {
            List<String> answers = new ArrayList<>();
            for (Object item : rawList) {
                if (item == null || item.toString().isBlank()) {
                    return null;
                }
                answers.add(item.toString().trim().toUpperCase());
            }
            return answers;
        }
        if (evidence instanceof String str && str.trim().startsWith("[")) {
            try {
                JsonNode parsed = objectMapper.readTree(str);
                if (parsed.isArray()) {
                    List<String> answers = new ArrayList<>();
                    for (JsonNode item : parsed) {
                        answers.add(item.asText("").trim().toUpperCase());
                    }
                    return answers;
                }
            } catch (JsonProcessingException ignored) {
            }
        }
        return null;
    }
}
