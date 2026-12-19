package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * Submission – one student's work on one activity ("submissions" table).
 *
 * A student has at most one row per activity. A rejected challenge is sent again by updating that row.
 */
@Entity
@Table(
        name = "submissions",
        uniqueConstraints = @UniqueConstraint(name = "uk_submissions_activity_student", columnNames = {"activity_id", "student_email"}),
        indexes = @Index(name = "ix_submissions_student", columnList = "student_email")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Submission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "submission_id")
    private Long submissionId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "activity_id", nullable = false)
    private Activity activity;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "student_email", referencedColumnName = "email", nullable = false)
    private Student student;

    /** "quiz" or "doc". */
    @Column(name = "evidence_type", nullable = false)
    private String evidenceType;

    /** A JSON array of answer letters, or a JSON string. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "evidence", columnDefinition = "jsonb", nullable = false)
    private String evidence;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private SubmissionStatus status;

    /** Right answers in a quiz; null for challenges. */
    @Column(name = "correct")
    private Integer correct;

    @Column(name = "points_awarded", nullable = false)
    private int pointsAwarded;

    /** The teacher's comment, always present on a rejection. */
    @Column(name = "feedback", columnDefinition = "TEXT")
    private String feedback;

    /** Null only for submissions made before this table existed. */
    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;
}
