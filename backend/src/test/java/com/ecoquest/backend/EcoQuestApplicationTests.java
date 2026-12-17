package com.ecoquest.backend;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * EcoQuestApplicationTests – Phase 1 Application Context Test
 *
 * Verifies that the Spring Boot application context loads successfully,
 * including the database connection and all bean configurations.
 */
@SpringBootTest
@TestPropertySource(properties = {
    "spring.jpa.hibernate.ddl-auto=validate"
})
class EcoQuestApplicationTests {

    @Test
    void contextLoads() {
        // If this test passes, the Spring Boot application context
        // has loaded successfully, including the database connection.
    }
}
