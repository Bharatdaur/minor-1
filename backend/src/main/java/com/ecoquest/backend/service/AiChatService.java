package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.AiChatRequest;
import com.ecoquest.backend.dto.AiChatRequest.ChatTurn;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Submission;
import com.ecoquest.backend.entity.SubmissionStatus;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.SubmissionRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * AiChatService – Grounded educational AI Learning Assistant ("EcoGuide").
 *
 * Responsibilities:
 *   1. Explains environmental topics clearly using grounded activity context.
 *   2. Gives constructive quiz & submission feedback without leaking quiz answer keys.
 *   3. Recommends up to 3 real activities from Supabase PostgreSQL.
 *   4. Uses Google Gemini via GeminiClient when GEMINI_API_KEY is configured,
 *      with deterministic curated EcoQuest logic as a safe fallback.
 */
@Service
@RequiredArgsConstructor
public class AiChatService {

    private static final int MAX_MESSAGE_LENGTH = 2000;
    private static final int MAX_HISTORY_TURNS = 10;
    private static final int MAX_CATALOG_ITEMS = 20;
    private static final int MAX_SUGGESTIONS = 3;

    private final ActivityRepository activityRepository;
    private final StudentRepository studentRepository;
    private final SubmissionRepository submissionRepository;
    private final QuizScorer quizScorer;
    private final GeminiClient geminiClient;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> chat(Authentication authentication, AiChatRequest request) {
        if (request == null || AuthHelper.isBlank(request.getMessage())) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Message is required.");
        }

        String userMessage = request.getMessage().trim();
        if (userMessage.length() > MAX_MESSAGE_LENGTH) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Message must be " + MAX_MESSAGE_LENGTH + " characters or fewer."
            );
        }

        String role = resolveRole(authentication);
        String userEmail = authentication != null ? authentication.getName() : null;

        Optional<Activity> currentActivity = AuthHelper.isBlank(request.getActivity_slug())
                ? Optional.empty()
                : activityRepository.findBySlug(request.getActivity_slug().trim());

        List<Activity> catalog = activityRepository.findFirstPage(PageRequest.of(0, MAX_CATALOG_ITEMS));

        Optional<Student> student = "ROLE_STUDENT".equals(role) && !AuthHelper.isBlank(userEmail)
                ? studentRepository.findByEmail(userEmail)
                : Optional.empty();
        List<Submission> studentSubmissions = student.isPresent()
                ? submissionRepository.findByStudent(userEmail)
                : List.of();

        List<Map<String, Object>> suggestions = selectSuggestions(
                catalog,
                currentActivity.orElse(null),
                studentSubmissions,
                userMessage
        );

        List<ChatTurn> sanitizedHistory = sanitizeHistory(request.getHistory());
        String systemPrompt = buildSystemPrompt(
                role,
                student.orElse(null),
                studentSubmissions,
                currentActivity.orElse(null),
                catalog
        );

        Optional<String> geminiReply = geminiClient.generateReply(systemPrompt, sanitizedHistory, userMessage);
        String mode = geminiReply.isPresent() ? "gemini" : "curated";
        String reply = geminiReply.orElseGet(() -> buildCuratedReply(
                userMessage,
                role,
                student.orElse(null),
                studentSubmissions,
                currentActivity.orElse(null),
                suggestions
        ));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("reply", reply);
        body.put("suggestions", suggestions);
        body.put("mode", mode);
        return ResponseEntity.ok(body);
    }

    private String resolveRole(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            return "GUEST";
        }
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .findFirst()
                .orElse("GUEST");
    }

    private List<ChatTurn> sanitizeHistory(List<ChatTurn> rawHistory) {
        if (rawHistory == null || rawHistory.isEmpty()) {
            return List.of();
        }
        int start = Math.max(0, rawHistory.size() - MAX_HISTORY_TURNS);
        List<ChatTurn> cleaned = new ArrayList<>();
        for (int i = start; i < rawHistory.size(); i++) {
            ChatTurn turn = rawHistory.get(i);
            if (turn == null || AuthHelper.isBlank(turn.getText())) {
                continue;
            }
            String text = turn.getText().trim();
            if (text.length() > MAX_MESSAGE_LENGTH) {
                text = text.substring(0, MAX_MESSAGE_LENGTH);
            }
            String role = "model".equalsIgnoreCase(turn.getRole()) ? "model" : "user";
            cleaned.add(new ChatTurn(role, text));
        }
        return cleaned;
    }

    private String buildSystemPrompt(
            String role,
            Student student,
            List<Submission> submissions,
            Activity currentActivity,
            List<Activity> catalog) {

        StringBuilder sb = new StringBuilder();
        sb.append("You are EcoGuide, the educational AI assistant for EcoQuest, a gamified environmental education platform.\n");
        sb.append("Rules:\n");
        sb.append("- Help users learn environmental concepts (water conservation, waste reduction, energy, biodiversity, climate), understand quiz/challenge feedback, and choose EcoQuest activities.\n");
        sb.append("- NEVER reveal quiz answer letters (A, B, C, or D) or directly solve a quiz question before submission; give conceptual hints instead.\n");
        sb.append("- Only recommend activities that appear in the Available EcoQuest Activities list below. Refer to 'Challange' activities as challenges in prose.\n");
        sb.append("- Keep replies concise, encouraging, factual, and plain text (avoid complex markdown tables).\n");
        sb.append("- EcoQuest point rules: Lesson quiz gives 10 points (30 points if score >= 80%). Approved challenge gives 50 points. Levels: Eco Beginner (0-199), Green Explorer (200-499), Eco Warrior (500-999), Planet Guardian (1000+).\n\n");

        sb.append("Current User Role: ").append(roleLabel(role)).append("\n");

        if (student != null) {
            sb.append(String.format(
                    "Student Progress: Name=%s, EcoPoints=%d, Level=%s, Streak=%d.\n",
                    student.getName(),
                    student.getEcopoints(),
                    levelName(student.getEcopoints()),
                    student.getStreak()
            ));
            if (!submissions.isEmpty()) {
                sb.append("Recent Submissions:\n");
                submissions.stream().limit(5).forEach(sub -> sb.append(formatSubmissionSummary(sub)).append("\n"));
            }
        }

        if (currentActivity != null) {
            sb.append("\nCurrently Viewing Activity:\n");
            sb.append("- Title: ").append(currentActivity.getTitle()).append("\n");
            sb.append("- Type: ").append(displayType(currentActivity.getType())).append("\n");
            sb.append("- Description: ").append(currentActivity.getDescription()).append("\n");
            sb.append("- Content: ").append(truncate(currentActivity.getContent(), 600)).append("\n");
            if (currentActivity.getType() == ActivityType.Learning && !AuthHelper.isBlank(currentActivity.getQuiz())) {
                sb.append("- Quiz Topics (without answers): ").append(extractQuizQuestionTitles(currentActivity.getQuiz())).append("\n");
            } else if (currentActivity.getType() == ActivityType.Challange) {
                sb.append("- Required Evidence Prompts: ").append(extractPromptSummary(currentActivity.getEvidences())).append("\n");
            }
        }

        if (!catalog.isEmpty()) {
            sb.append("\nAvailable EcoQuest Activities:\n");
            for (Activity act : catalog) {
                sb.append(String.format("- [%s] %s (slug: %s): %s%n",
                        displayType(act.getType()), act.getTitle(), act.getSlug(), truncate(act.getDescription(), 120)));
            }
        }

        return sb.toString();
    }

    private List<Map<String, Object>> selectSuggestions(
            List<Activity> catalog,
            Activity currentActivity,
            List<Submission> submissions,
            String userMessage) {

        if (catalog.isEmpty()) {
            return List.of();
        }

        Set<String> completedOrPending = submissions.stream()
                .filter(s -> s.getStatus() != SubmissionStatus.rejected)
                .map(s -> s.getActivity().getSlug())
                .collect(Collectors.toSet());

        String currentSlug = currentActivity != null ? currentActivity.getSlug() : null;
        String queryLower = userMessage.toLowerCase(Locale.ROOT);
        List<String> keywords = extractKeywords(queryLower);

        List<Activity> candidates = catalog.stream()
                .filter(a -> !a.getSlug().equals(currentSlug))
                .sorted(Comparator.comparingInt((Activity a) -> scoreActivity(a, completedOrPending, currentActivity, keywords)).reversed()
                        .thenComparingLong(Activity::getActivity_id))
                .limit(MAX_SUGGESTIONS)
                .toList();

        List<Map<String, Object>> result = new ArrayList<>();
        for (Activity a : candidates) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("slug", a.getSlug());
            item.put("title", a.getTitle());
            item.put("type", a.getType().name());
            item.put("reason", buildSuggestionReason(a, completedOrPending, currentActivity, keywords));
            result.add(item);
        }
        return result;
    }

    private int scoreActivity(
            Activity activity,
            Set<String> completedOrPending,
            Activity currentActivity,
            List<String> keywords) {

        int score = 0;
        if (!completedOrPending.contains(activity.getSlug())) {
            score += 20;
        }
        if (currentActivity != null && currentActivity.getType() != activity.getType()) {
            score += 5; // Pair lessons with real-world challenges
        }
        String haystack = (activity.getTitle() + " " + activity.getDescription()).toLowerCase(Locale.ROOT);
        for (String kw : keywords) {
            if (haystack.contains(kw)) {
                score += 10;
            }
        }
        return score;
    }

    private String buildSuggestionReason(
            Activity activity,
            Set<String> completedOrPending,
            Activity currentActivity,
            List<String> keywords) {

        String haystack = (activity.getTitle() + " " + activity.getDescription()).toLowerCase(Locale.ROOT);
        for (String kw : keywords) {
            if (haystack.contains(kw)) {
                return "Matches your question about " + kw;
            }
        }
        if (!completedOrPending.contains(activity.getSlug())) {
            if (currentActivity != null && currentActivity.getType() == ActivityType.Learning
                    && activity.getType() == ActivityType.Challange) {
                return "Real-world challenge to apply your lesson (+50 pts on approval)";
            }
            return activity.getType() == ActivityType.Learning
                    ? "Lesson + quiz (up to 30 Eco Points)"
                    : "Hands-on challenge (50 Eco Points on approval)";
        }
        return "Revisit this " + displayType(activity.getType()).toLowerCase(Locale.ROOT);
    }

    private String buildCuratedReply(
            String message,
            String role,
            Student student,
            List<Submission> submissions,
            Activity currentActivity,
            List<Map<String, Object>> suggestions) {

        String q = message.toLowerCase(Locale.ROOT);

        if (containsAny(q, "progress", "points", "streak", "level", "island", "score", "feedback", "quiz")) {
            if (student != null) {
                return buildStudentFeedbackReply(student, submissions, currentActivity, q);
            }
            if (currentActivity != null && currentActivity.getType() == ActivityType.Learning) {
                return "For '" + currentActivity.getTitle() + "', read through the module carefully first: "
                        + truncate(currentActivity.getContent(), 220)
                        + " Scoring 80% or higher on the quiz earns 30 Eco Points (10 points otherwise) and increases your streak by 1.";
            }
            return "Lessons award 10 Eco Points on completion (30 points for 80%+ quiz accuracy), and teacher-approved challenges award 50 Eco Points. "
                    + "Students level up from Eco Beginner (0) to Green Explorer (200), Eco Warrior (500), and Planet Guardian (1000+).";
        }

        if (containsAny(q, "hint", "help", "explain", "what is", "how", "why", "this activity", "this topic") && currentActivity != null) {
            if (currentActivity.getType() == ActivityType.Learning) {
                return "Here is a concept guide for '" + currentActivity.getTitle() + "' without giving away quiz answers: "
                        + truncate(currentActivity.getContent(), 280)
                        + " Focus on the core cause-and-effect details in the lesson before picking your option.";
            }
            return "For the challenge '" + currentActivity.getTitle() + "', " + truncate(currentActivity.getDescription(), 180)
                    + " Submit clear photo or document proof matching what your teacher asked for ("
                    + extractPromptSummary(currentActivity.getEvidences()) + ") to earn 50 Eco Points once approved.";
        }

        if ("ROLE_TEACHER".equals(role)) {
            return "As a teacher on EcoQuest, you can pair short Learning modules (with 3-5 concept check questions) alongside practical Challange activities where students upload photo/document evidence. "
                    + "Try topics like household water auditing, plastic-free lunches, native tree care, or campus energy checks.";
        }

        if (containsAny(q, "water", "fresh", "rain", "drip", "river", "ocean")) {
            return explainTopic(
                    "Only about 3% of Earth's water is fresh water, and most of that is locked in glaciers and ice caps. "
                            + "Simple daily habits like fixing leaks, turning off taps while brushing, reusing greywater for plants, and drip irrigation cut household and farm water waste dramatically.",
                    suggestions
            );
        }
        if (containsAny(q, "plastic", "waste", "recycle", "compost", "trash", "lunch", "zero")) {
            return explainTopic(
                    "Reducing waste starts with refusing single-use plastics (bottles, wrappers, straws) and separating wet organic waste for composting from dry recyclables. "
                            + "Composting kitchen scraps keeps methane-producing waste out of landfills and creates nutrient-rich soil.",
                    suggestions
            );
        }
        if (containsAny(q, "energy", "solar", "electric", "power", "wind", "light", "carbon")) {
            return explainTopic(
                    "Saving energy lowers fossil-fuel emissions right away: switch off unused lights and standby chargers, use natural daylight, choose LED bulbs, and transition toward renewable power like solar and wind.",
                    suggestions
            );
        }
        if (containsAny(q, "tree", "plant", "biodiversity", "forest", "nature", "soil", "climate")) {
            return explainTopic(
                    "Native trees and diverse plants cool local microclimates, anchor soil against erosion, absorb carbon dioxide, and shelter pollinators and birds. "
                            + "Protecting existing habitats and planting locally suited saplings makes ecosystems far more resilient.",
                    suggestions
            );
        }

        return explainTopic(
                "I'm EcoGuide, your EcoQuest learning assistant. Ask me about water conservation, waste reduction, clean energy, biodiversity, your quiz feedback, or which activity to try next!",
                suggestions
        );
    }

    private String buildStudentFeedbackReply(
            Student student,
            List<Submission> submissions,
            Activity currentActivity,
            String query) {

        int points = student.getEcopoints();
        String level = levelName(points);
        int toNext = pointsToNextLevel(points);
        StringBuilder reply = new StringBuilder();
        reply.append(String.format("Hi %s! You currently have %d Eco Points (%s) and an activity streak of %d.",
                student.getName(), points, level, student.getStreak()));
        if (toNext > 0) {
            reply.append(" You need ").append(toNext).append(" more points to reach the next level.");
        }

        Optional<Submission> rejected = submissions.stream()
                .filter(s -> s.getStatus() == SubmissionStatus.rejected)
                .findFirst();
        if (rejected.isPresent()) {
            Submission sub = rejected.get();
            reply.append(" Your teacher asked for a change on '")
                    .append(sub.getActivity().getTitle())
                    .append("'");
            if (!AuthHelper.isBlank(sub.getFeedback())) {
                reply.append(": \"").append(sub.getFeedback()).append("\"");
            }
            reply.append(". Review the prompt and resubmit to earn your points.");
            return reply.toString();
        }

        Optional<Submission> latestQuiz = submissions.stream()
                .filter(s -> "quiz".equals(s.getEvidenceType()))
                .findFirst();
        if (latestQuiz.isPresent() && containsAny(query, "quiz", "score", "feedback")) {
            Submission sub = latestQuiz.get();
            int total = quizScorer.key(sub.getActivity().getQuiz()).size();
            if (sub.getCorrect() != null && total > 0) {
                reply.append(String.format(" On your recent quiz '%s', you got %d of %d right and earned %d points.",
                        sub.getActivity().getTitle(), sub.getCorrect(), total, sub.getPointsAwarded()));
                if (sub.getPointsAwarded() < QuizScorer.LEARNING_BASE_POINTS + QuizScorer.QUIZ_HIGH_SCORE_BONUS) {
                    reply.append(" Aim for 80%+ on your next quiz to unlock the 30-point bonus!");
                }
            }
            return reply.toString();
        }

        if (currentActivity != null && currentActivity.getType() == ActivityType.Learning) {
            reply.append(" Tip for '").append(currentActivity.getTitle())
                    .append("': read the module notes carefully before answering to aim for the 80%+ bonus.");
        }
        return reply.toString();
    }

    private String explainTopic(String base, List<Map<String, Object>> suggestions) {
        if (suggestions.isEmpty()) {
            return base;
        }
        String firstTitle = String.valueOf(suggestions.get(0).get("title"));
        return base + " Check out the suggested activity \"" + firstTitle + "\" below to put it into practice.";
    }

    private String formatSubmissionSummary(Submission sub) {
        String title = sub.getActivity().getTitle();
        if ("quiz".equals(sub.getEvidenceType()) && sub.getCorrect() != null) {
            int total = quizScorer.key(sub.getActivity().getQuiz()).size();
            return String.format("- Quiz '%s': status=%s, score=%d/%d, points=%d",
                    title, sub.getStatus().name(), sub.getCorrect(), total, sub.getPointsAwarded());
        }
        return String.format("- Challenge '%s': status=%s, points=%d, teacher_feedback=%s",
                title, sub.getStatus().name(), sub.getPointsAwarded(),
                AuthHelper.isBlank(sub.getFeedback()) ? "none" : sub.getFeedback());
    }

    private String extractQuizQuestionTitles(String quizJson) {
        try {
            JsonNode questions = objectMapper.readTree(quizJson).path("questions");
            List<String> titles = new ArrayList<>();
            for (JsonNode q : questions) {
                String t = q.path("title").asText("");
                if (!t.isBlank()) {
                    titles.add(t);
                }
            }
            return titles.isEmpty() ? "General environmental concepts" : String.join(" | ", titles);
        } catch (Exception ex) {
            return "General environmental concepts";
        }
    }

    private String extractPromptSummary(String evidencesJson) {
        if (AuthHelper.isBlank(evidencesJson)) {
            return "photo or document proof";
        }
        try {
            JsonNode arr = objectMapper.readTree(evidencesJson);
            List<String> prompts = new ArrayList<>();
            for (JsonNode item : arr) {
                if (!item.has("student_email")) {
                    String ev = item.path("evidence").asText("");
                    if (!ev.isBlank()) {
                        prompts.add(ev);
                    }
                }
            }
            return prompts.isEmpty() ? "photo or document proof" : String.join("; ", prompts);
        } catch (Exception ex) {
            return "photo or document proof";
        }
    }

    private List<String> extractKeywords(String text) {
        Set<String> stop = Set.of("the", "and", "for", "with", "that", "this", "what", "how", "can", "you", "about", "help", "give", "some", "next", "activity", "activities");
        List<String> words = new ArrayList<>();
        for (String token : text.split("[^a-z0-9]+")) {
            if (token.length() >= 3 && !stop.contains(token)) {
                words.add(token);
            }
        }
        return words;
    }

    private boolean containsAny(String text, String... needles) {
        for (String needle : needles) {
            if (text.contains(needle)) {
                return true;
            }
        }
        return false;
    }

    private String roleLabel(String role) {
        return switch (role) {
            case "ROLE_STUDENT" -> "Student";
            case "ROLE_TEACHER" -> "Teacher";
            case "ROLE_ADMIN", "ROLE_HR", "ROLE_STUDENT_MANAGER" -> "Admin";
            default -> "Visitor";
        };
    }

    private String displayType(ActivityType type) {
        return type == ActivityType.Learning ? "Lesson" : "Challenge";
    }

    private String levelName(int points) {
        if (points >= 1000) return "Planet Guardian";
        if (points >= 500) return "Eco Warrior";
        if (points >= 200) return "Green Explorer";
        return "Eco Beginner";
    }

    private int pointsToNextLevel(int points) {
        if (points >= 1000) return 0;
        if (points >= 500) return 1000 - points;
        if (points >= 200) return 500 - points;
        return 200 - points;
    }

    private String truncate(String text, int max) {
        if (text == null) return "";
        String normalized = text.replaceAll("\\s+", " ").trim();
        return normalized.length() <= max ? normalized : normalized.substring(0, max - 3) + "...";
    }
}
