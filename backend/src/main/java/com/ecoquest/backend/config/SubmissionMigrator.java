package com.ecoquest.backend.config;

import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Submission;
import com.ecoquest.backend.entity.SubmissionStatus;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.SubmissionRepository;
import com.ecoquest.backend.service.QuizScorer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * SubmissionMigrator – copies student work from the old activities.evidences field into "submissions".
 *
 * Old work already earned its points, so it arrives as approved and no points are added.
 * The old field is left as it is, and running this again changes nothing.
 */
@Configuration
@RequiredArgsConstructor
@Slf4j
public class SubmissionMigrator {

    private final ActivityRepository activityRepository;
    private final StudentRepository studentRepository;
    private final SubmissionRepository submissionRepository;
    private final QuizScorer quizScorer;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transaction;

    @Bean
    CommandLineRunner copyEmbeddedSubmissions() {
        return args -> {
            int copied = 0;
            for (Long id : activityRepository.findIdsWithEmbeddedSubmissions()) {
                Integer count = transaction.execute(status -> copy(id));
                copied += count == null ? 0 : count;
            }
            if (copied > 0) {
                log.info("SubmissionMigrator: copied {} earlier submissions.", copied);
            }
        };
    }

    private int copy(Long activityId) {
        Activity activity = activityRepository.findById(activityId).orElseThrow();
        JsonNode entries;
        try {
            entries = objectMapper.readTree(activity.getEvidences());
        } catch (Exception ex) {
            log.warn("SubmissionMigrator: activity {} has unreadable evidences.", activityId);
            return 0;
        }
        List<String> key = quizScorer.key(activity.getQuiz());
        int copied = 0;
        for (JsonNode entry : entries) {
            String email = entry.path("student_email").asText("");
            Optional<Student> student = studentRepository.findByEmail(email);
            if (student.isEmpty() || submissionRepository.findOne(activityId, email).isPresent()) {
                continue;
            }
            boolean isQuiz = "quiz".equals(entry.path("evidence_type").asText());
            Integer correct = null;
            if (isQuiz) {
                List<String> answers = new ArrayList<>();
                entry.path("evidence").forEach(answer -> answers.add(answer.asText("").trim().toUpperCase()));
                correct = quizScorer.countCorrect(key, answers);
            }
            submissionRepository.save(Submission.builder()
                    .activity(activity)
                    .student(student.get())
                    .evidenceType(isQuiz ? "quiz" : "doc")
                    .evidence(entry.path("evidence").toString())
                    .status(SubmissionStatus.approved)
                    .correct(correct)
                    .pointsAwarded(isQuiz ? quizScorer.points(correct, key.size()) : QuizScorer.CHALLENGE_POINTS)
                    .build());
            copied++;
        }
        return copied;
    }
}
