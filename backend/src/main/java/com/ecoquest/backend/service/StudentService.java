package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.ActivitySubmitRequest;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * StudentService – Business logic for Student profile and activity submission.
 */
@Service
@RequiredArgsConstructor
public class StudentService {

    private static final int LEARNING_BASE_POINTS = 10;
    private static final int QUIZ_HIGH_SCORE_BONUS = 20;
    private static final int CHALLENGE_POINTS = 50;

    private final StudentRepository studentRepository;
    private final ActivityRepository activityRepository;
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
     * POST /student/activity-submit/<activity_slug>
     * Records a quiz or document submission, prevents duplicates per student,
     * appends the submission to the activity's JSONB evidences array, increments
     * submission count, and updates student ecopoints and streak.
     */
    @Transactional
    public ResponseEntity<Map<String, Object>> submitActivity(
            String studentEmail, String slug, ActivitySubmitRequest request) {

        if (request == null || AuthHelper.isBlank(request.getEvidence_type()) || request.getEvidence() == null) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Fields evidence_type and evidence are required."
            );
        }

        String evidenceType = request.getEvidence_type().trim();
        if (!"quiz".equals(evidenceType) && !"doc".equals(evidenceType)) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Invalid evidence_type. Must be 'quiz' or 'doc'."
            );
        }

        Optional<Student> studentOpt = studentRepository.findByEmail(studentEmail);
        if (studentOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Student not found.");
        }

        Optional<Activity> activityOpt = activityRepository.findBySlug(slug);
        if (activityOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }

        Student student = studentOpt.get();
        Activity activity = activityOpt.get();

        // Validate evidence_type matches activity type
        if (activity.getType() == ActivityType.Learning && !"quiz".equals(evidenceType)) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Learning activity requires evidence_type 'quiz'."
            );
        }
        if (activity.getType() == ActivityType.Challange && !"doc".equals(evidenceType)) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Challange activity requires evidence_type 'doc'."
            );
        }

        ArrayNode evidencesArray = parseEvidencesArray(activity.getEvidences());
        if (hasStudentAlreadySubmitted(evidencesArray, studentEmail)) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Activity already submitted by this student."
            );
        }

        int pointsEarned;
        JsonNode normalizedEvidence;

        if ("quiz".equals(evidenceType)) {
            List<String> submittedAnswers = extractAnswerList(request.getEvidence());
            if (submittedAnswers == null || submittedAnswers.isEmpty()) {
                return AuthHelper.errorResponse(
                        HttpStatus.BAD_REQUEST,
                        "Quiz submission evidence must be a non-empty array of answers."
                );
            }
            pointsEarned = evaluateQuizPoints(activity.getQuiz(), submittedAnswers);
            if (pointsEarned < 0) {
                return AuthHelper.errorResponse(
                        HttpStatus.BAD_REQUEST,
                        "Submitted answers count does not match quiz questions."
                );
            }
            normalizedEvidence = objectMapper.valueToTree(submittedAnswers);
        } else {
            if (!(request.getEvidence() instanceof String docEvidence) || docEvidence.isBlank()) {
                return AuthHelper.errorResponse(
                        HttpStatus.BAD_REQUEST,
                        "Document submission evidence must be a non-empty string."
                );
            }
            pointsEarned = CHALLENGE_POINTS;
            normalizedEvidence = objectMapper.valueToTree(docEvidence.trim());
        }

        // Record submission entry in activity evidences JSONB
        ObjectNode submissionNode = objectMapper.createObjectNode();
        submissionNode.put("evidence_type", evidenceType);
        submissionNode.set("evidence", normalizedEvidence);
        submissionNode.put("student_email", studentEmail);
        evidencesArray.add(submissionNode);

        try {
            activity.setEvidences(objectMapper.writeValueAsString(evidencesArray));
        } catch (JsonProcessingException ex) {
            return AuthHelper.errorResponse(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to serialize submission.");
        }

        activity.setSubmissions(activity.getSubmissions() + 1);
        student.setEcopoints(student.getEcopoints() + pointsEarned);
        student.setStreak(student.getStreak() + 1);

        activityRepository.save(activity);
        studentRepository.save(student);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Activity submitted successfully");
        body.put("ecopoints", student.getEcopoints());
        body.put("streak", student.getStreak());
        return ResponseEntity.ok(body);
    }

    private ArrayNode parseEvidencesArray(String rawEvidences) {
        if (AuthHelper.isBlank(rawEvidences)) {
            return objectMapper.createArrayNode();
        }
        try {
            JsonNode node = objectMapper.readTree(rawEvidences);
            if (node.isArray()) {
                return (ArrayNode) node;
            }
        } catch (JsonProcessingException ignored) {
        }
        return objectMapper.createArrayNode();
    }

    private boolean hasStudentAlreadySubmitted(ArrayNode evidencesArray, String studentEmail) {
        for (JsonNode node : evidencesArray) {
            if (node.has("student_email") && studentEmail.equalsIgnoreCase(node.get("student_email").asText())) {
                return true;
            }
        }
        return false;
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

    private int evaluateQuizPoints(String quizJson, List<String> submittedAnswers) {
        if (AuthHelper.isBlank(quizJson)) {
            return LEARNING_BASE_POINTS;
        }
        try {
            JsonNode quizNode = objectMapper.readTree(quizJson);
            JsonNode questions = quizNode.get("questions");
            if (questions == null || !questions.isArray() || questions.isEmpty()) {
                return LEARNING_BASE_POINTS;
            }
            if (submittedAnswers.size() != questions.size()) {
                return -1;
            }
            int correct = 0;
            for (int i = 0; i < questions.size(); i++) {
                String expected = questions.get(i).path("ans").asText("").trim().toUpperCase();
                if (expected.equals(submittedAnswers.get(i))) {
                    correct++;
                }
            }
            double percentage = (correct * 100.0) / questions.size();
            return percentage >= 80.0
                    ? LEARNING_BASE_POINTS + QUIZ_HIGH_SCORE_BONUS
                    : LEARNING_BASE_POINTS;
        } catch (JsonProcessingException ex) {
            return LEARNING_BASE_POINTS;
        }
    }
}
