package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Admin – JPA Entity mapped to the "admins" table in Supabase PostgreSQL.
 *
 * PRIMARY KEY: email (String)
 * No admin_id. No surrogate key of any kind.
 *
 * Properties (exactly as specified in the technical plan):
 *   - Name     : admin's full name
 *   - Email    : primary key (email address)
 *   - Password : BCrypt-hashed password
 *   - Role     : one of [admin, hr, student_manager]
 *
 * RBAC (defined in tech plan, enforced in Phase 3+):
 *   - admin + hr            : manage other admin accounts, manage teacher accounts
 *   - admin + student_manager : manage student accounts
 */
@Entity
@Table(name = "admins")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Admin {

    /** Primary key – admin's email address. No auto-generated ID. */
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

    /**
     * Role determines what the admin is permitted to manage.
     * Stored as a String column using the enum's name().
     * Allowed values: admin, hr, student_manager
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false)
    private AdminRole role;
}
