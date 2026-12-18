package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;

/**
 * Student – JPA Entity mapped to the "students" table in Supabase PostgreSQL.
 *
 * PRIMARY KEY: email (String)
 * No student_id. No surrogate key of any kind.
 *
 * Properties (exactly as specified in the technical plan):
 *   - name        : student's full name
 *   - scholar_no  : unique scholar/enrollment number
 *   - email       : primary key (email address)
 *   - password    : BCrypt-hashed password (NEVER stored in plaintext)
 *   - ecopoints   : gamification score (default 0)
 *   - streak      : consecutive activity streak count (default 0)
 */
// Writes only changed columns, so renaming a student cannot overwrite points earned at the same moment.
@DynamicUpdate
@Entity
@Table(name = "students")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Student {

    /** Primary key – student's email address. No auto-generated ID. */
    @Id
    @Column(name = "email", nullable = false, unique = true)
    private String email;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "scholar_no", nullable = false, unique = true)
    private String scholar_no;

    /**
     * Password stored as a BCrypt hash.
     * NEVER store or expose plaintext passwords.
     */
    @Column(name = "password", nullable = false)
    private String password;

    /** Gamification score – defaults to 0 on account creation. */
    @Column(name = "ecopoints", nullable = false)
    @Builder.Default
    private int ecopoints = 0;

    /** Consecutive activity streak – defaults to 0 on account creation. */
    @Column(name = "streak", nullable = false)
    @Builder.Default
    private int streak = 0;
}
