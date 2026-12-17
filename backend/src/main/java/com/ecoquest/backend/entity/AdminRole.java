package com.ecoquest.backend.entity;

/**
 * AdminRole – Enum for Admin account roles.
 *
 * Exactly three roles are permitted as defined in the technical plan.
 * No other roles may be added.
 *
 * Values preserved exactly as specified:
 *   - admin
 *   - hr
 *   - student_manager
 */
public enum AdminRole {
    admin,
    hr,
    student_manager
}
