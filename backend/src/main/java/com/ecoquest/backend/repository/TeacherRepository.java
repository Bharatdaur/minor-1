package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.Teacher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/**
 * TeacherRepository – Spring Data JPA repository for Teacher entity.
 *
 * Primary key type: String (email)
 * No teacher_id. No numeric surrogate key.
 *
 * findById(email) is inherited from JpaRepository and works correctly
 * since email is the @Id field.
 */
@Repository
public interface TeacherRepository extends JpaRepository<Teacher, String> {

    /**
     * Find a teacher by their email address.
     * Used during authentication (login) to retrieve the account.
     *
     * @param email the teacher's email (primary key)
     * @return Optional<Teacher>
     */
    Optional<Teacher> findByEmail(String email);

    /**
     * Check if a teacher exists with the given email.
     * Useful for account creation validation (Phase 4+).
     *
     * @param email the email to check
     * @return true if a teacher with this email exists
     */
    boolean existsByEmail(String email);

    @Query("""
            SELECT t FROM Teacher t
            WHERE LOWER(t.name) LIKE :pattern ESCAPE '!' OR LOWER(t.email) LIKE :pattern ESCAPE '!'
            ORDER BY t.name ASC, t.email ASC
            """)
    Page<Teacher> search(@Param("pattern") String pattern, Pageable pageable);
}
