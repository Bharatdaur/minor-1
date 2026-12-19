package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.AiChatRequest;
import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Submission;
import com.ecoquest.backend.entity.SubmissionStatus;
import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.SubmissionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiChatServiceTest {

    @Mock private ActivityRepository activityRepository;
    @Mock private StudentRepository studentRepository;
    @Mock private SubmissionRepository submissionRepository;
    @Mock private GeminiClient geminiClient;

    private AiChatService service;
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        service = new AiChatService(
                activityRepository,
                studentRepository,
                submissionRepository,
                new QuizScorer(mapper),
                geminiClient,
                mapper
        );
    }

    @Test
    void rejectsBlankAndOversizedMessages() {
        ResponseEntity<Map<String, Object>> blank = service.chat(null, new AiChatRequest("   ", null, null));
        assertThat(blank.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(blank.getBody()).containsEntry("error", "Message is required.");

        ResponseEntity<Map<String, Object>> tooLong = service.chat(null, new AiChatRequest("a".repeat(2001), null, null));
        assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void usesGeminiReplyWhenConfiguredAndNeverLeaksQuizAnswers() {
        Teacher teacher = Teacher.builder().email("t@x.in").name("Anita").password("h").build();
        Activity quizLesson = Activity.builder()
                .activity_id(1L)
                .slug("water-quiz")
                .type(ActivityType.Learning)
                .author(teacher)
                .title("Water Conservation")
                .description("Save freshwater")
                .content("Only 3% of Earth's water is fresh.")
                .quiz("{\"title\":\"Q\",\"questions\":[{\"title\":\"How much water is fresh?\",\"A\":\"50%\",\"B\":\"3%\",\"C\":\"25%\",\"D\":\"80%\",\"ans\":\"SECRET_KEY_B\"}]}")
                .build();
        Activity challenge = Activity.builder()
                .activity_id(2L)
                .slug("plastic-free")
                .type(ActivityType.Challange)
                .author(teacher)
                .title("Plastic-Free Lunch")
                .description("Skip single-use plastic")
                .content("Bring a reusable container.")
                .evidences("[{\"evidence_type\":\"doc\",\"evidence\":\"Photo of lunch\"}]")
                .build();

        Student student = Student.builder()
                .email("s@x.in").name("Asha").scholar_no("S1").password("h").ecopoints(120).streak(2).build();

        when(activityRepository.findBySlug("water-quiz")).thenReturn(Optional.of(quizLesson));
        when(activityRepository.findFirstPage(any(Pageable.class))).thenReturn(List.of(quizLesson, challenge));
        when(studentRepository.findByEmail("s@x.in")).thenReturn(Optional.of(student));
        when(submissionRepository.findByStudent("s@x.in")).thenReturn(List.of());
        when(geminiClient.generateReply(anyString(), anyList(), anyString()))
                .thenReturn(Optional.of("Think about glaciers locking up most freshwater."));

        var auth = new UsernamePasswordAuthenticationToken("s@x.in", null, List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
        ResponseEntity<Map<String, Object>> reply = service.chat(auth, new AiChatRequest("Give me a hint", "water-quiz", null));

        assertThat(reply.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(reply.getBody()).containsEntry("mode", "gemini");
        assertThat(reply.getBody()).containsEntry("reply", "Think about glaciers locking up most freshwater.");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> suggestions = (List<Map<String, Object>>) reply.getBody().get("suggestions");
        assertThat(suggestions).hasSize(1);
        assertThat(suggestions.get(0)).containsEntry("slug", "plastic-free");

        ArgumentCaptor<String> systemPrompt = ArgumentCaptor.forClass(String.class);
        verify(geminiClient).generateReply(systemPrompt.capture(), anyList(), anyString());
        assertThat(systemPrompt.getValue()).contains("Asha").contains("Water Conservation");
        assertThat(systemPrompt.getValue()).doesNotContain("SECRET_KEY_B");
    }

    @Test
    void fallsBackToCuratedGuideWithStudentQuizFeedbackWhenGeminiUnavailable() {
        Teacher teacher = Teacher.builder().email("t@x.in").name("Anita").password("h").build();
        Activity quizLesson = Activity.builder()
                .activity_id(1L)
                .slug("water-quiz")
                .type(ActivityType.Learning)
                .author(teacher)
                .title("Water Conservation")
                .description("Save freshwater")
                .content("Freshwater is scarce.")
                .quiz("{\"title\":\"Q\",\"questions\":[{\"title\":\"Q1\",\"A\":\"1\",\"B\":\"2\",\"C\":\"3\",\"D\":\"4\",\"ans\":\"B\"},{\"title\":\"Q2\",\"A\":\"1\",\"B\":\"2\",\"C\":\"3\",\"D\":\"4\",\"ans\":\"A\"}]}")
                .build();

        Student student = Student.builder()
                .email("s@x.in").name("Asha").scholar_no("S1").password("h").ecopoints(10).streak(1).build();
        Submission quizSub = Submission.builder()
                .submissionId(10L)
                .activity(quizLesson)
                .student(student)
                .evidenceType("quiz")
                .evidence("[\"B\",\"C\"]")
                .status(SubmissionStatus.approved)
                .correct(1)
                .pointsAwarded(10)
                .build();

        when(activityRepository.findFirstPage(any(Pageable.class))).thenReturn(List.of(quizLesson));
        when(studentRepository.findByEmail("s@x.in")).thenReturn(Optional.of(student));
        when(submissionRepository.findByStudent("s@x.in")).thenReturn(List.of(quizSub));
        when(geminiClient.generateReply(anyString(), anyList(), anyString())).thenReturn(Optional.empty());

        var auth = new UsernamePasswordAuthenticationToken("s@x.in", null, List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
        ResponseEntity<Map<String, Object>> reply = service.chat(auth, new AiChatRequest("Explain my quiz feedback", null, null));

        assertThat(reply.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(reply.getBody()).containsEntry("mode", "curated");
        assertThat((String) reply.getBody().get("reply"))
                .contains("Asha")
                .contains("1 of 2 right")
                .contains("80%+");
    }
}
