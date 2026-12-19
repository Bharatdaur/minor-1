package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Activity – JPA Entity mapped to the "activities" table in Supabase PostgreSQL.
 *
 * PRIMARY KEY: activity_id (Long, auto-generated)
 * This is the ONLY entity permitted to use a surrogate numeric ID.
 *
 * Properties (exactly as specified in the technical plan):
 *   - activity_id  : auto-increment Long PK
 *   - type         : ActivityType enum [Learning | Challange]
 *   - author       : Teacher's email (FK → teachers.email)
 *   - title        : activity title
 *   - description  : short description
 *   - content      : full activity content / instructions
 *   - quiz         : JSONB – quiz structure (optional; null for Challange type)
 *   - evidences    : JSONB – what a challenge asks students to submit (student work lives in "submissions")
 *   - slug         : unique URL-friendly identifier
 *   - submissions  : integer count of student submissions
 *
 * JSON column format (quiz):
 * {
 *   "title": "string",
 *   "duration": number (optional, in minutes),
 *   "questions": [
 *     { "title": "", "A": "", "B": "", "C": "", "D": "", "ans": "" }
 *   ]
 * }
 *
 * JSON column format (evidences – array of Evidence objects):
 * [
 *   { "evidence_type": "quiz"|"doc", "evidence": "string", "student_email": "string" }
 * ]
 *
 * "Challange" spelling is intentionally preserved from the technical specification.
 */
@Entity
@Table(name = "activities")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Activity {

    /**
     * activity_id – Auto-generated primary key.
     * This is the only approved surrogate key in the entire system.
     */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "activity_id")
    private Long activity_id;

    /**
     * Type of activity.
     * Allowed values: Learning, Challange (exact spelling from spec)
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false)
    private ActivityType type;

    /**
     * Author – the Teacher who created this activity.
     * FK relationship: activities.author → teachers.email
     * Stored as a @ManyToOne referencing Teacher's email PK.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author", referencedColumnName = "email", nullable = false)
    private Teacher author;

    @Column(name = "title", nullable = false)
    private String title;

    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "content", nullable = false, columnDefinition = "TEXT")
    private String content;

    /**
     * quiz – Stored as PostgreSQL JSONB.
     * Contains the quiz structure for Learning-type activities.
     * Null for Challange-type activities.
     *
     * Format:
     * {
     *   "title": "string",
     *   "duration": number (optional, minutes),
     *   "questions": [ { "title":"", "A":"", "B":"", "C":"", "D":"", "ans":"" } ]
     * }
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "quiz", columnDefinition = "jsonb")
    private String quiz;

    /**
     * evidences – Stored as PostgreSQL JSONB array.
     * Array of Evidence objects recording student submissions.
     *
     * Format: [ { "evidence_type": "quiz"|"doc", "evidence": "string", "student_email": "string" } ]
     *
     * Initialised as an empty JSON array [].
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "evidences", columnDefinition = "jsonb")
    @Builder.Default
    private String evidences = "[]";

    /**
     * slug – Unique URL-friendly identifier for this activity.
     * Used in endpoints: /activity/<slug>, /student/activity-submit/<slug>
     */
    @Column(name = "slug", nullable = false, unique = true)
    private String slug;

    /**
     * submissions – Count of student submissions for this activity.
     * Incremented when a student successfully submits evidence.
     * Defaults to 0 on activity creation.
     */
    @Column(name = "submissions", nullable = false)
    @Builder.Default
    private int submissions = 0;
}
