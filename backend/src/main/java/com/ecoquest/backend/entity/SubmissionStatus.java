package com.ecoquest.backend.entity;

/** Quizzes are approved automatically. Challenges wait for the teacher who set them. */
public enum SubmissionStatus {
    pending,
    approved,
    rejected
}
