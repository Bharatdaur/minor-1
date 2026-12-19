package com.ecoquest.backend.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.Statement;

/**
 * SupabaseRlsInitializer – Secures public schema tables in Supabase PostgreSQL.
 *
 * Ensures Row Level Security (RLS) is enabled on all backend tables and revokes
 * direct PostgREST access from Supabase's public 'anon' and 'authenticated' roles.
 * All application traffic goes exclusively through Spring Boot (which connects as
 * the table owner / 'postgres' role with BYPASSRLS).
 */
@Configuration
@Slf4j
public class SupabaseRlsInitializer {

    private static final String[] TABLES = {
            "public.admins",
            "public.students",
            "public.teachers",
            "public.activities",
            "public.submissions",
            "public.refresh_tokens"
    };

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    CommandLineRunner enforceSupabaseRls(DataSource dataSource) {
        return args -> {
            try (Connection connection = dataSource.getConnection()) {
                DatabaseMetaData meta = connection.getMetaData();
                if (!"PostgreSQL".equalsIgnoreCase(meta.getDatabaseProductName())) {
                    return;
                }

                try (Statement stmt = connection.createStatement()) {
                    for (String table : TABLES) {
                        stmt.execute("ALTER TABLE IF EXISTS " + table + " ENABLE ROW LEVEL SECURITY");
                    }

                    // Revoke direct PostgREST privileges if Supabase roles exist
                    stmt.execute("""
                        DO $$
                        BEGIN
                            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                                REVOKE ALL ON TABLE %1$s FROM anon;
                            END IF;
                            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                                REVOKE ALL ON TABLE %1$s FROM authenticated;
                            END IF;
                        END $$;
                        """.formatted(String.join(", ", TABLES)));
                }
                log.info("SupabaseRlsInitializer: RLS enabled and public PostgREST grants revoked on {}.", String.join(", ", TABLES));
            } catch (Exception ex) {
                log.warn("SupabaseRlsInitializer: Could not apply RLS rules: {}", ex.getMessage());
            }
        };
    }
}
