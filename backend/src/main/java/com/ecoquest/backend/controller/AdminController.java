package com.ecoquest.backend.controller;

import com.ecoquest.backend.dto.AdminAccountRequest;
import com.ecoquest.backend.dto.LoginRequest;
import com.ecoquest.backend.dto.StudentAccountRequest;
import com.ecoquest.backend.dto.TeacherAccountRequest;
import com.ecoquest.backend.service.AdminAuthService;
import com.ecoquest.backend.service.AdminService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * AdminController – REST controller for admin authentication and RBAC user management.
 *
 * Endpoints:
 *   POST /admin/login
 *   GET  /admin/refresh
 *   POST /admin/create-admin     (roles: admin, hr)
 *   PUT  /admin/create-admin     (roles: admin, hr)
 *   POST /admin/create-teacher   (roles: admin, hr)
 *   PUT  /admin/create-teacher   (roles: admin, hr)
 *   POST /admin/create-student   (roles: admin, student_manager)
 *   PUT  /admin/create-student   (roles: admin, student_manager)
 */
@RestController
@RequestMapping("/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminAuthService adminAuthService;
    private final AdminService adminService;

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(
            @RequestBody LoginRequest request,
            HttpServletResponse response) {
        return adminAuthService.login(request.getEmail(), request.getPassword(), response);
    }

    @GetMapping("/refresh")
    public ResponseEntity<Map<String, Object>> refresh(
            HttpServletRequest request,
            HttpServletResponse response) {
        return adminAuthService.refresh(request, response);
    }

    @PostMapping("/create-admin")
    public ResponseEntity<Map<String, Object>> createAdmin(@RequestBody AdminAccountRequest request) {
        return adminService.createAdmin(request);
    }

    @PutMapping("/create-admin")
    public ResponseEntity<Map<String, Object>> updateAdmin(@RequestBody AdminAccountRequest request) {
        return adminService.updateAdmin(request);
    }

    @PostMapping("/create-teacher")
    public ResponseEntity<Map<String, Object>> createTeacher(@RequestBody TeacherAccountRequest request) {
        return adminService.createTeacher(request);
    }

    @PutMapping("/create-teacher")
    public ResponseEntity<Map<String, Object>> updateTeacher(@RequestBody TeacherAccountRequest request) {
        return adminService.updateTeacher(request);
    }

    @PostMapping("/create-student")
    public ResponseEntity<Map<String, Object>> createStudent(@RequestBody StudentAccountRequest request) {
        return adminService.createStudent(request);
    }

    @PutMapping("/create-student")
    public ResponseEntity<Map<String, Object>> updateStudent(@RequestBody StudentAccountRequest request) {
        return adminService.updateStudent(request);
    }

    @GetMapping("/students")
    public ResponseEntity<Map<String, Object>> listStudents(@RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page) {
        return adminService.listStudents(q, page);
    }

    @GetMapping("/teachers")
    public ResponseEntity<Map<String, Object>> listTeachers(@RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page) {
        return adminService.listTeachers(q, page);
    }

    @GetMapping("/admins")
    public ResponseEntity<Map<String, Object>> listAdmins(@RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page) {
        return adminService.listAdmins(q, page);
    }
}
