package com.ecoquest.backend.repository;

import com.ecoquest.backend.entity.AccountType;
import com.ecoquest.backend.entity.RefreshToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, String> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM RefreshToken t WHERE t.tokenId = :id")
    Optional<RefreshToken> findForUse(@Param("id") String id);

    @Modifying
    @Query("DELETE FROM RefreshToken t WHERE t.family = :family")
    void deleteFamily(@Param("family") String family);

    @Modifying
    @Query("DELETE FROM RefreshToken t WHERE t.accountType = :type AND t.email = :email")
    void deleteAccount(@Param("type") AccountType type, @Param("email") String email);

    @Modifying
    @Query("DELETE FROM RefreshToken t WHERE t.expiresAt < :now")
    void deleteExpired(@Param("now") Instant now);
}
