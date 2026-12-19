package com.ecoquest.backend.controller;

import com.ecoquest.backend.dto.ActivitySubmitRequest;
import com.ecoquest.backend.dto.LoginRequest;
import com.ecoquest.backend.service.StudentAuthService;
import com.ecoquest.backend.service.StudentService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * StudentController – REST controller for student authentication, profile, and activity submissions.
 *
 * Endpoints:
 *   POST /student/login
 *   GET  /student/refresh
 *   GET  /student/profile
 *   POST /student/activity-submit/<activity_slug>
 */
@RestController
@RequestMapping("/student")
@RequiredArgsConstructor
public class StudentController {

    private final StudentAuthService studentAuthService;
    private final StudentService studentService;

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(
            @RequestBody LoginRequest request,
            HttpServletResponse response) {
        return studentAuthService.login(request.getEmail(), request.getPassword(), response);
    }

    @GetMapping("/refresh")
    public ResponseEntity<Map<String, Object>> refresh(
            HttpServletRequest request,
            HttpServletResponse response) {
        return studentAuthService.refresh(request, response);
    }

    @GetMapping("/profile")
    public ResponseEntity<Map<String, Object>> getProfile(Authentication authentication) {
        return studentService.getProfile(authentication.getName());
    }

    @PostMapping("/activity-submit/{activitySlug}")
    public ResponseEntity<Map<String, Object>> submitActivity(
            @PathVariable String activitySlug,
            @RequestBody ActivitySubmitRequest request,
            Authentication authentication) {
        return studentService.submitActivity(authentication.getName(), activitySlug, request);
    }

    @GetMapping("/submissions")
    public ResponseEntity<Map<String, Object>> getSubmissions(Authentication authentication) {
        return studentService.getSubmissions(authentication.getName());
    }
}
