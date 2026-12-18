package com.ecoquest.backend.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/**
 * RefreshToken – server-side record of an issued refresh token ("refresh_tokens" table).
 *
 * Holds only the token's id, never the token. Deleting the record ends the session.
 * All tokens that descend from one login share a family.
 */
@Entity
@Table(name = "refresh_tokens", indexes = {
        @Index(name = "ix_refresh_tokens_family", columnList = "family"),
        @Index(name = "ix_refresh_tokens_account", columnList = "account_type, email")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RefreshToken {

    @Id
    @Column(name = "token_id")
    private String tokenId;

    @Column(name = "family", nullable = false)
    private String family;

    @Enumerated(EnumType.STRING)
    @Column(name = "account_type", nullable = false)
    private AccountType accountType;

    @Column(name = "email", nullable = false)
    private String email;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    /** When the token was exchanged for a newer one. */
    @Column(name = "used_at")
    private Instant usedAt;
}
