package com.ecoquest.backend.entity;

/**
 * ActivityType – Enum for Activity type classification.
 *
 * Exactly two types are permitted as defined in the technical plan.
 *
 * IMPORTANT: "Challange" is intentionally misspelled to match the
 * exact spelling used in the technical specification document.
 * Do NOT correct to "Challenge" – this would break the spec.
 *
 * Values:
 *   - Learning
 *   - Challange  (preserved from spec)
 */
public enum ActivityType {
    Learning,
    Challange
}
