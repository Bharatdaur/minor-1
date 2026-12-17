package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.Student;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/**
 * StudentRepository – Spring Data JPA repository for Student entity.
 *
 * Primary key type: String (email)
 * No student_id. No numeric surrogate key.
 *
 * findById(email) is inherited from JpaRepository and works correctly
 * since email is the @Id field.
 */
@Repository
public interface StudentRepository extends JpaRepository<Student, String> {

    /**
     * Find a student by their email address.
     * Used during authentication (login) to retrieve the account.
     *
     * @param email the student's email (primary key)
     * @return Optional<Student>
     */
    Optional<Student> findByEmail(String email);

    /**
     * Check if a student exists with the given email.
     * Useful for registration validation (Phase 4+).
     *
     * @param email the email to check
     * @return true if a student with this email exists
     */
    boolean existsByEmail(String email);

    /**
     * Check if a student exists with the given scholar number.
     * Uses @Query because Spring Data's method-name parser misreads
     * the underscore in "scholar_no" as a property path separator.
     *
     * @param scholarNo the scholar number to check
     * @return true if a student with this scholar number exists
     */
    @org.springframework.data.jpa.repository.Query("SELECT COUNT(s) > 0 FROM Student s WHERE s.scholar_no = :scholarNo")
    boolean existsByScholarNo(@org.springframework.data.repository.query.Param("scholarNo") String scholarNo);
}
