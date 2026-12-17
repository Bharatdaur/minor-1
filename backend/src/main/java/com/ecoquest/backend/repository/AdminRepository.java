package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.Admin;
import com.ecoquest.backend.entity.AdminRole;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * AdminRepository – Spring Data JPA repository for Admin entity.
 *
 * Primary key type: String (email)
 * No admin_id. No numeric surrogate key.
 *
 * findById(email) is inherited from JpaRepository and works correctly
 * since email is the @Id field.
 */
@Repository
public interface AdminRepository extends JpaRepository<Admin, String> {

    /**
     * Find an admin by their email address.
     * Used during authentication (login) to retrieve the account.
     *
     * @param email the admin's email (primary key)
     * @return Optional<Admin>
     */
    Optional<Admin> findByEmail(String email);

    /**
     * Check if an admin exists with the given email.
     * Useful for account creation validation (Phase 4+).
     *
     * @param email the email to check
     * @return true if an admin with this email exists
     */
    boolean existsByEmail(String email);

    /**
     * Find all admins with a specific role.
     * Useful for RBAC queries (Phase 4+).
     *
     * @param role the AdminRole to filter by
     * @return List of admins with that role
     */
    List<Admin> findByRole(AdminRole role);
}
