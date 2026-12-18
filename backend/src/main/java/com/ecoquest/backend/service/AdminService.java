package com.ecoquest.backend.service;

import com.ecoquest.backend.dto.AdminAccountRequest;
import com.ecoquest.backend.dto.StudentAccountRequest;
import com.ecoquest.backend.dto.TeacherAccountRequest;
import com.ecoquest.backend.entity.AccountType;
import com.ecoquest.backend.entity.Admin;
import com.ecoquest.backend.entity.AdminRole;
import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.entity.Teacher;
import com.ecoquest.backend.repository.AdminRepository;
import com.ecoquest.backend.repository.StudentRepository;
import com.ecoquest.backend.repository.TeacherRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.ecoquest.backend.security.SessionService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * AdminService – RBAC-protected account management operations for Admin users.
 *
 * Access Matrix (enforced via SecurityConfig):
 *   - create/update Admin   : admin, hr
 *   - create/update Teacher : admin, hr
 *   - create/update Student : admin, student_manager
 */
@Service
@RequiredArgsConstructor
public class AdminService {

    private final AdminRepository adminRepository;
    private final TeacherRepository teacherRepository;
    private final StudentRepository studentRepository;
    private final PasswordEncoder passwordEncoder;
    private final SessionService sessionService;

    // ==================== ADMIN MANAGEMENT ====================

    @Transactional
    public ResponseEntity<Map<String, Object>> createAdmin(AdminAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())
                || AuthHelper.isBlank(request.getName())
                || AuthHelper.isBlank(request.getPassword())
                || AuthHelper.isBlank(request.getRole())) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Fields email, name, password, and role are required."
            );
        }

        AdminRole role = parseAdminRole(request.getRole());
        if (role == null) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Invalid role. Allowed values: admin, hr, student_manager."
            );
        }

        String email = request.getEmail().trim();
        if (adminRepository.existsByEmail(email)) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Admin account with this email already exists.");
        }

        Admin admin = Admin.builder()
                .email(email)
                .name(request.getName().trim())
                .password(passwordEncoder.encode(request.getPassword()))
                .role(role)
                .build();

        Admin saved = adminRepository.save(admin);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Admin created successfully");
        body.put("email", saved.getEmail());
        body.put("name", saved.getName());
        body.put("role", saved.getRole().name());
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @Transactional
    public ResponseEntity<Map<String, Object>> updateAdmin(AdminAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email is required to update an admin.");
        }

        Optional<Admin> adminOpt = adminRepository.findByEmail(request.getEmail().trim());
        if (adminOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Admin account not found.");
        }

        Admin admin = adminOpt.get();

        if (!AuthHelper.isBlank(request.getName())) {
            admin.setName(request.getName().trim());
        }
        if (!AuthHelper.isBlank(request.getPassword())) {
            admin.setPassword(passwordEncoder.encode(request.getPassword()));
            sessionService.endAll(AccountType.admin, admin.getEmail());
        }
        if (!AuthHelper.isBlank(request.getRole())) {
            AdminRole role = parseAdminRole(request.getRole());
            if (role == null) {
                return AuthHelper.errorResponse(
                        HttpStatus.BAD_REQUEST,
                        "Invalid role. Allowed values: admin, hr, student_manager."
                );
            }
            admin.setRole(role);
        }

        Admin updated = adminRepository.save(admin);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Admin updated successfully");
        body.put("email", updated.getEmail());
        body.put("name", updated.getName());
        body.put("role", updated.getRole().name());
        return ResponseEntity.ok(body);
    }

    // ==================== TEACHER MANAGEMENT ====================

    @Transactional
    public ResponseEntity<Map<String, Object>> createTeacher(TeacherAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())
                || AuthHelper.isBlank(request.getName())
                || AuthHelper.isBlank(request.getPassword())) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Fields email, name, and password are required."
            );
        }

        String email = request.getEmail().trim();
        if (teacherRepository.existsByEmail(email)) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Teacher account with this email already exists.");
        }

        Teacher teacher = Teacher.builder()
                .email(email)
                .name(request.getName().trim())
                .password(passwordEncoder.encode(request.getPassword()))
                .build();

        Teacher saved = teacherRepository.save(teacher);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Teacher created successfully");
        body.put("email", saved.getEmail());
        body.put("name", saved.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @Transactional
    public ResponseEntity<Map<String, Object>> updateTeacher(TeacherAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email is required to update a teacher.");
        }

        Optional<Teacher> teacherOpt = teacherRepository.findByEmail(request.getEmail().trim());
        if (teacherOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Teacher account not found.");
        }

        Teacher teacher = teacherOpt.get();

        if (!AuthHelper.isBlank(request.getName())) {
            teacher.setName(request.getName().trim());
        }
        if (!AuthHelper.isBlank(request.getPassword())) {
            teacher.setPassword(passwordEncoder.encode(request.getPassword()));
            sessionService.endAll(AccountType.teacher, teacher.getEmail());
        }

        Teacher updated = teacherRepository.save(teacher);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Teacher updated successfully");
        body.put("email", updated.getEmail());
        body.put("name", updated.getName());
        return ResponseEntity.ok(body);
    }

    // ==================== STUDENT MANAGEMENT ====================

    @Transactional
    public ResponseEntity<Map<String, Object>> createStudent(StudentAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())
                || AuthHelper.isBlank(request.getName())
                || AuthHelper.isBlank(request.getPassword())
                || AuthHelper.isBlank(request.getScholar_no())) {
            return AuthHelper.errorResponse(
                    HttpStatus.BAD_REQUEST,
                    "Fields email, name, password, and scholar_no are required."
            );
        }

        String email = request.getEmail().trim();
        String scholarNo = request.getScholar_no().trim();

        if (studentRepository.existsByEmail(email)) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Student account with this email already exists.");
        }
        if (studentRepository.existsByScholarNo(scholarNo)) {
            return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Student account with this scholar_no already exists.");
        }

        Student student = Student.builder()
                .email(email)
                .name(request.getName().trim())
                .password(passwordEncoder.encode(request.getPassword()))
                .scholar_no(scholarNo)
                .ecopoints(0)
                .streak(0)
                .build();

        Student saved = studentRepository.save(student);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Student created successfully");
        body.put("email", saved.getEmail());
        body.put("name", saved.getName());
        body.put("scholar_no", saved.getScholar_no());
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @Transactional
    public ResponseEntity<Map<String, Object>> updateStudent(StudentAccountRequest request) {
        if (request == null || AuthHelper.isBlank(request.getEmail())) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Email is required to update a student.");
        }

        Optional<Student> studentOpt = studentRepository.findByEmail(request.getEmail().trim());
        if (studentOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Student account not found.");
        }

        Student student = studentOpt.get();

        if (!AuthHelper.isBlank(request.getName())) {
            student.setName(request.getName().trim());
        }
        if (!AuthHelper.isBlank(request.getPassword())) {
            student.setPassword(passwordEncoder.encode(request.getPassword()));
            sessionService.endAll(AccountType.student, student.getEmail());
        }
        if (!AuthHelper.isBlank(request.getScholar_no())) {
            String newScholarNo = request.getScholar_no().trim();
            if (!newScholarNo.equals(student.getScholar_no()) && studentRepository.existsByScholarNo(newScholarNo)) {
                return AuthHelper.errorResponse(HttpStatus.CONFLICT, "Another student already uses this scholar_no.");
            }
            student.setScholar_no(newScholarNo);
        }
        if (request.getEcopoints() != null) {
            student.setEcopoints(request.getEcopoints());
        }
        if (request.getStreak() != null) {
            student.setStreak(request.getStreak());
        }

        Student updated = studentRepository.save(student);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Student updated successfully");
        body.put("email", updated.getEmail());
        body.put("name", updated.getName());
        body.put("scholar_no", updated.getScholar_no());
        return ResponseEntity.ok(body);
    }

    // ==================== LISTS ====================

    private static final int PAGE_SIZE = 20;

    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> listStudents(String query, int page) {
        return list(studentRepository::search, query, page, student -> {
            Map<String, Object> item = person(student.getEmail(), student.getName());
            item.put("scholar_no", student.getScholar_no());
            item.put("ecopoints", student.getEcopoints());
            item.put("streak", student.getStreak());
            return item;
        });
    }

    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> listTeachers(String query, int page) {
        return list(teacherRepository::search, query, page, teacher -> person(teacher.getEmail(), teacher.getName()));
    }

    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> listAdmins(String query, int page) {
        return list(adminRepository::search, query, page, admin -> {
            Map<String, Object> item = person(admin.getEmail(), admin.getName());
            item.put("role", admin.getRole().name());
            return item;
        });
    }

    private interface Search<T> {
        Page<T> run(String pattern, Pageable pageable);
    }

    private <T> ResponseEntity<Map<String, Object>> list(Search<T> search, String query, int page, Function<T, Map<String, Object>> toItem) {
        if (page < 0) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid page parameter.");
        }
        // Typed % and _ are ordinary characters, not wildcards.
        String text = query == null ? "" : query.trim().toLowerCase().replace("!", "!!").replace("%", "!%").replace("_", "!_");
        Page<T> found = search.run("%" + text + "%", PageRequest.of(page, PAGE_SIZE));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("items", found.getContent().stream().map(toItem).toList());
        body.put("total", found.getTotalElements());
        body.put("hasmore", found.hasNext());
        return ResponseEntity.ok(body);
    }

    private Map<String, Object> person(String email, String name) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("email", email);
        item.put("name", name);
        return item;
    }

    private AdminRole parseAdminRole(String rawRole) {
        if (AuthHelper.isBlank(rawRole)) {
            return null;
        }
        try {
            return AdminRole.valueOf(rawRole.trim().toLowerCase());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}
