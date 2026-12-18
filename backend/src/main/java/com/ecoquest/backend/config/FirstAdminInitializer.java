package com.ecoquest.backend.config;

import com.ecoquest.backend.entity.Admin;
import com.ecoquest.backend.entity.AdminRole;
import com.ecoquest.backend.repository.AdminRepository;
import com.ecoquest.backend.security.AuthHelper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * FirstAdminInitializer – creates the first full admin on an empty database from
 * FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD. Does nothing once any admin exists.
 */
@Configuration
@Slf4j
public class FirstAdminInitializer {

    @Bean
    CommandLineRunner createFirstAdmin(
            AdminRepository adminRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.first-admin.email:}") String email,
            @Value("${app.first-admin.password:}") String password) {
        return args -> {
            if (AuthHelper.isBlank(email) || AuthHelper.isBlank(password) || adminRepository.count() > 0) {
                return;
            }
            adminRepository.save(Admin.builder()
                    .email(email.trim())
                    .name("First Admin")
                    .password(passwordEncoder.encode(password))
                    .role(AdminRole.admin)
                    .build());
            log.info("FirstAdminInitializer: created the first admin account.");
        };
    }
}
