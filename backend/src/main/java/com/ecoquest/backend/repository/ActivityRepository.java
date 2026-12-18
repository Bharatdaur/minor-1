package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.entity.ActivityType;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * ActivityRepository – Spring Data JPA repository for Activity entity.
 *
 * Primary key type: Long (activity_id – the only approved surrogate key)
 */
@Repository
public interface ActivityRepository extends JpaRepository<Activity, Long> {

    /**
     * Find an activity by its unique slug with its author eagerly fetched.
     */
    @EntityGraph(attributePaths = {"author"})
    Optional<Activity> findBySlug(String slug);

    /**
     * Check if an activity with the given slug already exists.
     */
    boolean existsBySlug(String slug);

    /**
     * Fetch the first page of activities ordered by activity_id ascending.
     */
    @EntityGraph(attributePaths = {"author"})
    @Query("SELECT a FROM Activity a ORDER BY a.activity_id ASC")
    List<Activity> findFirstPage(Pageable pageable);

    /**
     * Fetch activities after the given cursor (activity_id) ordered ascending.
     */
    @EntityGraph(attributePaths = {"author"})
    @Query("SELECT a FROM Activity a WHERE a.activity_id > :cursor ORDER BY a.activity_id ASC")
    List<Activity> findAfterCursor(@Param("cursor") Long cursor, Pageable pageable);

    /**
     * Find all activities of a given type, with pagination.
     */
    Page<Activity> findByType(ActivityType type, Pageable pageable);

    /**
     * Find all activities authored by a specific teacher (by email).
     */
    Page<Activity> findByAuthor_Email(String email, Pageable pageable);

    /** One teacher's activities, newest first. */
    @Query("SELECT a FROM Activity a WHERE a.author.email = :email ORDER BY a.activity_id DESC")
    List<Activity> findAllByAuthor(@Param("email") String email);

    /** Locked while a student submits or the teacher edits, so neither sees a half-finished change. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Activity a WHERE a.slug = :slug")
    Optional<Activity> findBySlugForUpdate(@Param("slug") String slug);

    /** Activities whose evidences still hold student work from before the submissions table. */
    @Query(value = "SELECT activity_id FROM activities WHERE jsonb_path_exists(evidences, '$[*].student_email')", nativeQuery = true)
    List<Long> findIdsWithEmbeddedSubmissions();
}
