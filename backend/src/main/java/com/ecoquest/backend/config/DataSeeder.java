package com.ecoquest.backend.config;

import com.ecoquest.backend.entity.Admin;
import com.ecoquest.backend.entity.AdminRole;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.AdminRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.TeacherRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * DataSeeder – Inserts test accounts into Supabase for Phase 3 endpoint testing.
 *
 * IMPORTANT: This seeder is for DEVELOPMENT and TESTING only. Its passwords are public.
 * It runs only when SEED_DEMO_ACCOUNTS=true, and is off by default.
 *
 * Test accounts created:
 *   Student  : student@test.com / Test@1234
 *   Teacher  : teacher@test.com / Test@1234
 *   Admin    : admin@test.com   / Test@1234  (role: admin)
 *   Admin HR : hr@test.com      / Test@1234  (role: hr)
 *   Admin SM : sm@test.com      / Test@1234  (role: student_manager)
 *
 * Uses BCrypt hashing – passwords are NEVER stored in plaintext.
 * Only inserts if the account does not already exist (safe to restart).
 */
@Configuration
@ConditionalOnProperty(name = "app.seed-demo-accounts", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class DataSeeder {

    @Bean
    CommandLineRunner seedTestData(
            StudentRepository studentRepository,
            TeacherRepository teacherRepository,
            AdminRepository adminRepository,
            PasswordEncoder passwordEncoder) {

        return args -> {
            log.info("=== DataSeeder: Checking and seeding test accounts ===");

            // Seed Student
            if (!studentRepository.existsByEmail("student@test.com")) {
                Student student = Student.builder()
                        .email("student@test.com")
                        .name("Test Student")
                        .scholar_no("TEST001")
                        .password(passwordEncoder.encode("Test@1234"))
                        .ecopoints(0)
                        .streak(0)
                        .build();
                studentRepository.save(student);
                log.info("DataSeeder: Created student@test.com");
            } else {
                log.info("DataSeeder: student@test.com already exists, skipping.");
            }

            // Seed Teacher
            if (!teacherRepository.existsByEmail("teacher@test.com")) {
                Teacher teacher = Teacher.builder()
                        .email("teacher@test.com")
                        .name("Test Teacher")
                        .password(passwordEncoder.encode("Test@1234"))
                        .build();
                teacherRepository.save(teacher);
                log.info("DataSeeder: Created teacher@test.com");
            } else {
                log.info("DataSeeder: teacher@test.com already exists, skipping.");
            }

            // Seed Admin (role: admin)
            if (!adminRepository.existsByEmail("admin@test.com")) {
                Admin admin = Admin.builder()
                        .email("admin@test.com")
                        .name("Test Admin")
                        .password(passwordEncoder.encode("Test@1234"))
                        .role(AdminRole.admin)
                        .build();
                adminRepository.save(admin);
                log.info("DataSeeder: Created admin@test.com (role: admin)");
            } else {
                log.info("DataSeeder: admin@test.com already exists, skipping.");
            }

            // Seed Admin (role: hr)
            if (!adminRepository.existsByEmail("hr@test.com")) {
                Admin hr = Admin.builder()
                        .email("hr@test.com")
                        .name("Test HR Admin")
                        .password(passwordEncoder.encode("Test@1234"))
                        .role(AdminRole.hr)
                        .build();
                adminRepository.save(hr);
                log.info("DataSeeder: Created hr@test.com (role: hr)");
            } else {
                log.info("DataSeeder: hr@test.com already exists, skipping.");
            }

            // Seed Admin (role: student_manager)
            if (!adminRepository.existsByEmail("sm@test.com")) {
                Admin sm = Admin.builder()
                        .email("sm@test.com")
                        .name("Test Student Manager")
                        .password(passwordEncoder.encode("Test@1234"))
                        .role(AdminRole.student_manager)
                        .build();
                adminRepository.save(sm);
                log.info("DataSeeder: Created sm@test.com (role: student_manager)");
            } else {
                log.info("DataSeeder: sm@test.com already exists, skipping.");
            }

            log.info("=== DataSeeder: Done ===");
        };
    }
}
