package com.ecoquest.backend.service;

import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/** Quiz marking and the points rules, in one place. */
@Component
@RequiredArgsConstructor
public class QuizScorer {

    public static final int LEARNING_BASE_POINTS = 10;
    public static final int QUIZ_HIGH_SCORE_BONUS = 20;
    public static final int CHALLENGE_POINTS = 50;
    private static final double HIGH_SCORE = 0.8;

    private final ObjectMapper objectMapper;

    /** The right answers in order; empty if the activity has no readable quiz. */
    public List<String> key(String quizJson) {
        List<String> answers = new ArrayList<>();
        if (AuthHelper.isBlank(quizJson)) {
            return answers;
        }
        try {
            for (JsonNode question : objectMapper.readTree(quizJson).path("questions")) {
                answers.add(question.path("ans").asText("").trim().toUpperCase());
            }
        } catch (JsonProcessingException ignored) {
            answers.clear();
        }
        return answers;
    }

    public int countCorrect(List<String> key, List<String> answers) {
        int correct = 0;
        for (int i = 0; i < Math.min(key.size(), answers.size()); i++) {
            if (key.get(i).equals(answers.get(i))) {
                correct++;
            }
        }
        return correct;
    }

    public int points(int correct, int questions) {
        return questions > 0 && correct >= questions * HIGH_SCORE
                ? LEARNING_BASE_POINTS + QUIZ_HIGH_SCORE_BONUS
                : LEARNING_BASE_POINTS;
    }
}
