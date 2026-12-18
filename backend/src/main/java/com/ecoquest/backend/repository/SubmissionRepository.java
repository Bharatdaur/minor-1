package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.Submission;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SubmissionRepository extends JpaRepository<Submission, Long> {

    @Query("SELECT s FROM Submission s WHERE s.activity.activity_id = :activityId AND s.student.email = :email")
    Optional<Submission> findOne(@Param("activityId") Long activityId, @Param("email") String email);

    @Query("SELECT s FROM Submission s JOIN FETCH s.activity WHERE s.student.email = :email ORDER BY s.submissionId DESC")
    List<Submission> findByStudent(@Param("email") String email);

    /** Work waiting for review first, then the newest. */
    @Query("""
            SELECT s FROM Submission s JOIN FETCH s.student
            WHERE s.activity.activity_id = :activityId
            ORDER BY CASE WHEN s.status = com.ecoquest.backend.entity.SubmissionStatus.pending THEN 0 ELSE 1 END, s.submissionId DESC
            """)
    List<Submission> findByActivity(@Param("activityId") Long activityId);

    /** Locked so two reviews of the same work cannot both award points. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Submission s WHERE s.submissionId = :id")
    Optional<Submission> findForReview(@Param("id") Long id);

    /** Rows of [activity_id, pending count] for one teacher. */
    @Query("""
            SELECT s.activity.activity_id, COUNT(s) FROM Submission s
            WHERE s.activity.author.email = :author AND s.status = com.ecoquest.backend.entity.SubmissionStatus.pending
            GROUP BY s.activity.activity_id
            """)
    List<Object[]> countPendingByAuthor(@Param("author") String author);

    @Query("SELECT COUNT(s) > 0 FROM Submission s WHERE s.activity.activity_id = :activityId")
    boolean existsForActivity(@Param("activityId") Long activityId);
}
