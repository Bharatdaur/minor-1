package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Teacher – JPA Entity mapped to the "teachers" table in Supabase PostgreSQL.
 *
 * PRIMARY KEY: email (String)
 * No teacher_id. No surrogate key of any kind.
 *
 * Properties (exactly as specified in the technical plan):
 *   - Name     : teacher's full name
 *   - Email    : primary key (email address)
 *   - Password : BCrypt-hashed password
 *
 * Note: Properties are capitalised in the spec (Name, Email, Password).
 * Java field names follow camelCase conventions; column names use lowercase.
 */
@Entity
@Table(name = "teachers")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Teacher {

    /** Primary key – teacher's email address. No auto-generated ID. */
    @Id
    @Column(name = "email", nullable = false, unique = true)
    private String email;

    @Column(name = "name", nullable = false)
    private String name;

    /**
     * Password stored as a BCrypt hash.
     * NEVER store or expose plaintext passwords.
     */
    @Column(name = "password", nullable = false)
    private String password;
}
