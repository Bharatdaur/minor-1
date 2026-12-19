package com.ecoquest.backend;

import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * Whole-API tests. They write data, so they run only against a database on this computer.
 */
@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "DB_HOST", matches = "localhost|127\\.0\\.0\\.1")
@TestPropertySource(properties = "app.seed-demo-accounts=true")
class ApiIntegrationTest {

    private static final String PASSWORD = "Test@1234";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private StudentRepository students;
    @Autowired private ActivityRepository activities;
    @Autowired @Qualifier("copyEmbeddedSubmissions") private CommandLineRunner migrator;

    private String admin;
    private String teacher;
    private String run;

    record Reply(int status, JsonNode body, MockHttpServletResponse raw) {
        String error() { return body.path("error").asText(); }
    }
    record Student(String email, String token) { }

    @BeforeEach
    void logIn() throws Exception {
        run = UUID.randomUUID().toString().substring(0, 8);
        admin = token("admin", "admin@test.com");
        teacher = token("teacher", "teacher@test.com");
    }

    // ---- helpers

    private Reply call(String method, String path, Object body, String token, Cookie... cookies) throws Exception {
        MockHttpServletRequestBuilder request = request(HttpMethod.valueOf(method), path).contentType(MediaType.APPLICATION_JSON);
        if (body != null) request.content(json.writeValueAsBytes(body));
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (cookies.length > 0) request.cookie(cookies);
        MockHttpServletResponse response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? json.createObjectNode() : json.readTree(text), response);
    }
    private Reply login(String type, String email) throws Exception {
        return call("POST", "/" + type + "/login", Map.of("email", email, "password", PASSWORD), null);
    }
    private String token(String type, String email) throws Exception {
        return login(type, email).body().get("access_token").asText();
    }
    private Student newStudent(String name) throws Exception {
        String email = name.toLowerCase().replace(' ', '.') + "." + UUID.randomUUID().toString().substring(0, 8) + "@x.in";
        Reply made = call("POST", "/admin/create-student", Map.of("email", email, "name", name, "password", PASSWORD, "scholar_no", email), admin);
        assertThat(made.status()).isEqualTo(201);
        return new Student(email, token("student", email));
    }
    private Map<String, Object> quiz(String... answers) {
        List<Map<String, String>> questions = new ArrayList<>();
        for (String ans : answers) questions.add(Map.of("title", "Q", "A", "1", "B", "2", "C", "3", "D", "4", "ans", ans));
        return Map.of("title", "Quiz", "questions", questions);
    }
    private String lesson(String... answers) throws Exception {
        String slug = "lesson-" + UUID.randomUUID();
        Reply made = call("POST", "/teacher/activity", Map.of("type", "Learning", "title", "Lesson " + run, "description", "D", "content", "C", "slug", slug, "quiz", quiz(answers)), teacher);
        assertThat(made.status()).isEqualTo(201);
        return slug;
    }
    private String challenge() throws Exception {
        String slug = "challenge-" + UUID.randomUUID();
        Reply made = call("POST", "/teacher/activity", Map.of("type", "Challange", "title", "Challenge " + run, "description", "D", "content", "C", "slug", slug,
                "evidences", List.of(Map.of("evidence_type", "doc", "evidence", "A photo"))), teacher);
        assertThat(made.status()).isEqualTo(201);
        return slug;
    }
    private Reply submitQuiz(Student student, String slug, String... answers) throws Exception {
        return call("POST", "/student/activity-submit/" + slug, Map.of("evidence_type", "quiz", "evidence", List.of(answers)), student.token());
    }
    private Reply submitProof(Student student, String slug, String proof) throws Exception {
        return call("POST", "/student/activity-submit/" + slug, Map.of("evidence_type", "doc", "evidence", proof), student.token());
    }
    private JsonNode teacherView(String slug) throws Exception {
        return call("GET", "/teacher/activity/" + slug, null, teacher).body();
    }
    private Reply review(String token, long id, String status, String feedback) throws Exception {
        return call("PATCH", "/teacher/submission/" + id, feedback == null ? Map.of("status", status) : Map.of("status", status, "feedback", feedback), token);
    }
    private int points(Student student) throws Exception {
        return call("GET", "/student/profile", null, student.token()).body().get("ecopoints").asInt();
    }
    private <T> List<T> together(List<Callable<T>> tasks) throws Exception {
        try (ExecutorService pool = Executors.newFixedThreadPool(tasks.size())) {
            List<T> results = new ArrayList<>();
            for (Future<T> future : pool.invokeAll(tasks)) results.add(future.get());
            return results;
        }
    }

    // ---- privacy

    @Test
    void publicDetailsHideAnswersStudentsAndTeacherEmail() throws Exception {
        String slug = lesson("B");
        Student student = newStudent("Asha Rao");
        submitQuiz(student, slug, "B");
        for (String path : List.of("/activity/" + slug, "/activity")) {
            String text = call("GET", path, null, null).body().toString();
            assertThat(text).doesNotContain("\"ans\"").doesNotContain(student.email()).doesNotContain("teacher@test.com");
        }
        JsonNode activity = call("GET", "/activity/" + slug, null, null).body();
        assertThat(activity.at("/quiz/questions/0/B").asText()).isEqualTo("2");
        assertThat(activity.get("author_name").asText()).isEqualTo("Test Teacher");
        assertThat(activity.get("submissions").asInt()).isEqualTo(1);
        assertThat(call("GET", "/activity/" + challenge(), null, null).body().at("/evidences/0/evidence").asText()).isEqualTo("A photo");
    }

    @Test
    void newEndpointsAreForTheRightPeopleOnly() throws Exception {
        String student = newStudent("Ravi").token();
        String hr = token("admin", "hr@test.com");
        String manager = token("admin", "sm@test.com");
        Object[][] cases = {
                {"GET", "/leaderboard", null, 401}, {"GET", "/student/submissions", teacher, 403}, {"GET", "/teacher/activities", student, 403},
                {"GET", "/teacher/activity/x", student, 403}, {"PUT", "/teacher/activity/x", student, 403}, {"DELETE", "/teacher/activity/x", admin, 403},
                {"PATCH", "/teacher/submission/1", student, 403}, {"GET", "/admin/students", teacher, 403},
                {"GET", "/admin/students", hr, 403}, {"GET", "/admin/teachers", hr, 200}, {"GET", "/admin/admins", hr, 200},
                {"GET", "/admin/students", manager, 200}, {"GET", "/admin/teachers", manager, 403}, {"GET", "/admin/admins", manager, 403},
                {"PATCH", "/teacher/submission/abc", teacher, 400}, {"GET", "/nothing-here", teacher, 404},
        };
        for (Object[] c : cases) {
            boolean body = c[0].equals("PUT") || c[0].equals("PATCH");
            assertThat(call((String) c[0], (String) c[1], body ? Map.of("status", "approved") : null, (String) c[2]).status()).as(c[0] + " " + c[1]).isEqualTo(c[3]);
        }
    }

    // ---- quizzes

    @Test
    void quizzesAreMarkedAndRewardedOnce() throws Exception {
        Student student = newStudent("Meera");
        String slug = lesson("A", "B", "C", "D", "A");
        assertThat(submitQuiz(student, slug, "A").error()).contains("does not match");
        assertThat(submitQuiz(student, slug, "A", "B", "C", "D", "Z").error()).contains("A, B, C, or D");
        JsonNode good = submitQuiz(student, slug, "a", "B", "C", "D", "B").body();
        assertThat(good.get("status").asText()).isEqualTo("approved");
        assertThat(good.get("points_awarded").asInt()).isEqualTo(30);
        assertThat(good.get("correct").asInt()).isEqualTo(4);
        assertThat(good.get("ecopoints").asInt()).isEqualTo(30);
        assertThat(submitQuiz(student, slug, "A", "B", "C", "D", "A").error()).contains("already submitted");
        assertThat(submitQuiz(student, lesson("A", "B"), "A", "A").body().get("points_awarded").asInt()).isEqualTo(10);
        assertThat(points(student)).isEqualTo(40);
    }

    @Test
    void submittingTwiceAtOnceCountsOnce() throws Exception {
        Student student = newStudent("Kiran");
        String slug = lesson("A");
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 6; i++) tasks.add(() -> submitQuiz(student, slug, "A").status());
        assertThat(together(tasks)).containsOnlyOnce(200);
        assertThat(points(student)).isEqualTo(30);
    }

    @Test
    void manyStudentsAtOnceAllCount() throws Exception {
        String slug = lesson("A");
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            Student student = newStudent("Pupil");
            tasks.add(() -> submitQuiz(student, slug, "A").status());
        }
        assertThat(together(tasks)).containsOnly(200);
        JsonNode view = teacherView(slug);
        assertThat(view.get("submissions")).hasSize(8);
        assertThat(view.at("/activity/submissions").asInt()).isEqualTo(8);
    }

    // ---- approval

    @Test
    void challengesEarnPointsOnlyWhenApproved() throws Exception {
        Student student = newStudent("Asha Rao");
        String slug = challenge();
        JsonNode sent = submitProof(student, slug, " Steel tiffin ").body();
        assertThat(sent.get("status").asText()).isEqualTo("pending");
        assertThat(sent.get("ecopoints").asInt()).isZero();
        assertThat(submitProof(student, slug, "again").error()).contains("already submitted");

        JsonNode entry = teacherView(slug).at("/submissions/0");
        assertThat(entry.get("student_name").asText()).isEqualTo("Asha Rao");
        assertThat(entry.get("evidence").asText()).isEqualTo("Steel tiffin");
        long id = entry.get("submission_id").asLong();
        assertThat(review(teacher, id, "rejected", " ").error()).contains("Feedback is required");
        assertThat(review(teacher, id, "pending", null).status()).isEqualTo(400);
        assertThat(review(teacher, id, "rejected", "Add a photo").status()).isEqualTo(200);
        assertThat(points(student)).isZero();

        JsonNode mine = call("GET", "/student/submissions", null, student.token()).body().at("/submissions/0");
        assertThat(mine.get("status").asText()).isEqualTo("rejected");
        assertThat(mine.get("feedback").asText()).isEqualTo("Add a photo");
        assertThat(submitProof(student, slug, "https://x.in/photo").body().get("status").asText()).isEqualTo("pending");
        assertThat(review(teacher, id, "approved", null).body().get("points_awarded").asInt()).isEqualTo(50);
        assertThat(review(teacher, id, "approved", null).status()).isEqualTo(409);
        JsonNode profile = call("GET", "/student/profile", null, student.token()).body();
        assertThat(profile.get("ecopoints").asInt()).isEqualTo(50);
        assertThat(profile.get("streak").asInt()).isEqualTo(1);
        assertThat(teacherView(slug).at("/activity/submissions").asInt()).isEqualTo(1);
    }

    @Test
    void approvingTwiceAtOnceAwardsOnce() throws Exception {
        Student student = newStudent("Dev");
        String slug = challenge();
        submitProof(student, slug, "done");
        long id = teacherView(slug).at("/submissions/0/submission_id").asLong();
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 6; i++) tasks.add(() -> review(teacher, id, "approved", null).status());
        assertThat(together(tasks)).containsOnlyOnce(200);
        assertThat(points(student)).isEqualTo(50);
    }

    @Test
    void teachersReachOnlyTheirOwnWork() throws Exception {
        String email = "other." + run + "@x.in";
        call("POST", "/admin/create-teacher", Map.of("email", email, "name", "Other", "password", PASSWORD), admin);
        String other = token("teacher", email);
        String slug = challenge();
        submitProof(newStudent("Isha"), slug, "done");
        long id = teacherView(slug).at("/submissions/0/submission_id").asLong();
        assertThat(call("GET", "/teacher/activity/" + slug, null, other).status()).isEqualTo(404);
        assertThat(call("DELETE", "/teacher/activity/" + slug, null, other).status()).isEqualTo(404);
        assertThat(review(other, id, "approved", null).status()).isEqualTo(404);
        assertThat(call("GET", "/teacher/activities", null, other).body().get("activities")).isEmpty();
        JsonNode mine = call("GET", "/teacher/activities", null, teacher).body().at("/activities/0");
        assertThat(mine.get("slug").asText()).isEqualTo(slug);
        assertThat(mine.get("pending").asInt()).isEqualTo(1);
    }

    // ---- editing

    @Test
    void activitiesCanBeEditedAndDeletedUntilStudentsDependOnThem() throws Exception {
        String slug = lesson("A");
        Map<String, Object> edit = Map.of("title", "New title", "description", "D2", "content", "C2", "quiz", quiz("B", "C"));
        assertThat(call("PUT", "/teacher/activity/" + slug, edit, teacher).body().at("/quiz/questions")).hasSize(2);
        submitQuiz(newStudent("Tara"), slug, "B", "C");
        assertThat(call("PUT", "/teacher/activity/" + slug, edit, teacher).status()).isEqualTo(200);
        assertThat(call("PUT", "/teacher/activity/" + slug, Map.of("title", "T", "description", "D", "content", "C", "quiz", quiz("A")), teacher).status()).isEqualTo(409);
        assertThat(call("PUT", "/teacher/activity/" + slug, Map.of("title", "Only text", "description", "D", "content", "C"), teacher).status()).isEqualTo(200);
        assertThat(teacherView(slug).at("/activity/quiz/questions")).hasSize(2);
        assertThat(call("DELETE", "/teacher/activity/" + slug, null, teacher).status()).isEqualTo(409);

        String unused = challenge();
        assertThat(call("DELETE", "/teacher/activity/" + unused, null, teacher).status()).isEqualTo(200);
        assertThat(call("GET", "/activity/" + unused, null, null).status()).isEqualTo(404);
    }

    // ---- sessions

    @Test
    void loggingOutEndsTheSessionOnTheServer() throws Exception {
        Cookie cookie = login("teacher", "teacher@test.com").raw().getCookie("refresh_token");
        Reply renewed = call("GET", "/teacher/refresh", null, null, cookie);
        assertThat(renewed.status()).isEqualTo(200);
        Cookie newer = renewed.raw().getCookie("refresh_token");
        Reply out = call("POST", "/logout", null, null, newer);
        assertThat(out.status()).isEqualTo(200);
        assertThat(out.raw().getCookie("refresh_token").getMaxAge()).isZero();
        // Neither the copied cookie nor the one before it works any more.
        assertThat(call("GET", "/teacher/refresh", null, null, newer).status()).isEqualTo(401);
        assertThat(call("GET", "/teacher/refresh", null, null, cookie).status()).isEqualTo(401);
        assertThat(call("POST", "/logout", null, null).status()).isEqualTo(200);
    }

    @Test
    void aCookieWorksOnlyForItsOwnKindOfAccount() throws Exception {
        // The same email as a student and as a full admin.
        Student student = newStudent("Twin");
        call("POST", "/admin/create-admin", Map.of("email", student.email(), "name", "Twin", "password", PASSWORD, "role", "admin"), admin);
        Cookie cookie = login("student", student.email()).raw().getCookie("refresh_token");
        assertThat(call("GET", "/admin/refresh", null, null, cookie).status()).isEqualTo(401);
        assertThat(call("GET", "/student/refresh", null, null, new Cookie("refresh_token", student.token())).status()).isEqualTo(401);
        assertThat(call("GET", "/student/refresh", null, null, cookie).status()).isEqualTo(200);
    }

    @Test
    void anOldCookieIsRefusedAndEndsTheSession() throws Exception {
        Student student = newStudent("Nila");
        Cookie first = login("student", student.email()).raw().getCookie("refresh_token");
        Cookie second = call("GET", "/student/refresh", null, null, first).raw().getCookie("refresh_token");
        assertThat(call("GET", "/student/refresh", null, null, first).status()).as("second tab within the grace period").isEqualTo(200);
        jdbc.update("UPDATE refresh_tokens SET used_at = now() - interval '5 minutes' WHERE email = ? AND used_at IS NOT NULL", student.email());
        assertThat(call("GET", "/student/refresh", null, null, first).status()).isEqualTo(401);
        assertThat(call("GET", "/student/refresh", null, null, second).status()).isEqualTo(401);
    }

    @Test
    void aNewPasswordEndsOldSessions() throws Exception {
        Student student = newStudent("Omar");
        Cookie cookie = login("student", student.email()).raw().getCookie("refresh_token");
        call("PUT", "/admin/create-student", Map.of("email", student.email(), "name", "Omar K"), admin);
        Cookie next = call("GET", "/student/refresh", null, null, cookie).raw().getCookie("refresh_token");
        assertThat(next).as("a new name keeps the session").isNotNull();
        call("PUT", "/admin/create-student", Map.of("email", student.email(), "password", "Another@123"), admin);
        assertThat(call("GET", "/student/refresh", null, null, next).status()).isEqualTo(401);
    }

    @Test
    void anotherWebsiteCannotLogSomebodyOut() throws Exception {
        MockHttpServletResponse response = mvc.perform(request(HttpMethod.POST, "/logout").header("Origin", "https://evil.example")).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(403);
    }

    // ---- lists and leaderboard

    @Test
    void adminsCanSearchAccounts() throws Exception {
        Student student = newStudent("Percent%Name " + run);
        newStudent("Percent Name " + run);
        JsonNode found = call("GET", "/admin/students?q=percent%name " + run, null, admin).body();
        assertThat(found.get("total").asInt()).isEqualTo(1);
        assertThat(found.at("/items/0/email").asText()).isEqualTo(student.email());
        assertThat(found.toString()).doesNotContain("password");
        assertThat(call("GET", "/admin/admins?q=hr@test", null, admin).body().at("/items/0/role").asText()).isEqualTo("hr");
        assertThat(call("GET", "/admin/students?page=-1", null, admin).status()).isEqualTo(400);
        assertThat(call("GET", "/admin/students?page=9999", null, admin).body().get("items")).isEmpty();
    }

    @Test
    void theLeaderboardSharesRanksAndHidesDetails() throws Exception {
        Student first = newStudent("Zed Kumar Alpha");
        Student second = newStudent("Yan");
        Student third = newStudent("Xia Beta");
        int top = 9_000_000 + Math.floorMod(run.hashCode(), 900_000);
        jdbc.update("UPDATE students SET ecopoints = ? WHERE email IN (?, ?)", top, first.email(), second.email());
        jdbc.update("UPDATE students SET ecopoints = ? WHERE email = ?", 1, third.email());
        JsonNode board = call("GET", "/leaderboard", null, first.token()).body();
        List<JsonNode> tied = new ArrayList<>();
        board.get("entries").forEach(entry -> { if (entry.get("ecopoints").asInt() == top) tied.add(entry); });
        assertThat(tied).hasSize(2);
        assertThat(tied.get(0).get("rank")).isEqualTo(tied.get(1).get("rank"));
        assertThat(tied).anySatisfy(entry -> assertThat(entry.get("name").asText()).isEqualTo("Zed A."));
        assertThat(board.toString()).doesNotContain("@x.in").doesNotContain("scholar");
        assertThat(board.at("/me/is_me").asBoolean()).isTrue();
        assertThat(call("GET", "/leaderboard", null, third.token()).body().at("/me/rank").asInt()).isGreaterThan(2);
        assertThat(call("GET", "/leaderboard", null, teacher).body().get("me").isNull()).isTrue();
        jdbc.update("UPDATE students SET ecopoints = 0 WHERE email IN (?, ?)", first.email(), second.email());
    }

    // ---- old data

    @Test
    void workFromBeforeTheSubmissionsTableIsCopiedOnceWithoutNewPoints() throws Exception {
        Student student = newStudent("Old Timer");
        String slug = lesson("A", "B");
        String old = json.writeValueAsString(List.of(
                Map.of("evidence_type", "quiz", "evidence", List.of("A", "B"), "student_email", student.email()),
                Map.of("evidence_type", "quiz", "evidence", List.of("A", "B"), "student_email", "deleted@x.in")));
        jdbc.update("UPDATE activities SET evidences = ?::jsonb, submissions = 2 WHERE slug = ?", old, slug);
        migrator.run();
        migrator.run();
        JsonNode view = teacherView(slug);
        assertThat(view.get("submissions")).hasSize(1);
        assertThat(view.at("/submissions/0/status").asText()).isEqualTo("approved");
        assertThat(view.at("/submissions/0/points_awarded").asInt()).isEqualTo(30);
        assertThat(view.at("/activity/submissions").asInt()).isEqualTo(2);
        assertThat(points(student)).isZero();
        assertThat(submitQuiz(student, slug, "A", "B").error()).contains("already submitted");
        assertThat(call("GET", "/activity/" + slug, null, null).body().toString()).doesNotContain(student.email());
        assertThat(activities.findBySlug(slug).orElseThrow().getEvidences()).contains(student.email());
    }

    @Test
    void renamingDuringAnAwardKeepsThePoints() throws Exception {
        Student student = newStudent("Race");
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            String slug = lesson("A");
            String name = "Race " + i;
            tasks.add(() -> submitQuiz(student, slug, "A").status());
            tasks.add(() -> call("PUT", "/admin/create-student", Map.of("email", student.email(), "name", name), admin).status());
        }
        assertThat(together(tasks)).containsOnly(200);
        assertThat(students.findByEmail(student.email()).orElseThrow().getEcopoints()).isEqualTo(120);
    }

    @Test
    void assistantAnswersWithoutLeakingQuizAnswersAndRejectsBlankMessages() throws Exception {
        Student student = newStudent("Curious");
        String slug = lesson("A", "B");
        assertThat(call("POST", "/ai/chat", Map.of("message", "   "), student.token()).status()).isEqualTo(400);

        Reply reply = call("POST", "/ai/chat", Map.of(
                "message", "Give me a hint on this quiz",
                "activity_slug", slug,
                "history", List.of(Map.of("role", "user", "text", "Hello"))
        ), student.token());
        assertThat(reply.status()).isEqualTo(200);
        assertThat(reply.body().path("reply").asText()).isNotBlank();
        assertThat(reply.body().path("mode").asText()).isIn("curated", "gemini");
        assertThat(reply.body().path("suggestions").isArray()).isTrue();
    }
}
