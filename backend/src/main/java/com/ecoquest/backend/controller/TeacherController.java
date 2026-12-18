package com.ecoquest.backend.controller;

import com.ecoquest.backend.dto.ReviewRequest;
import com.ecoquest.backend.dto.CreateActivityRequest;
import com.ecoquest.backend.dto.LoginRequest;
import com.ecoquest.backend.service.TeacherAuthService;
import com.ecoquest.backend.service.TeacherService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * TeacherController – REST controller for teacher authentication and activity creation.
 *
 * Endpoints:
 *   POST /teacher/login
 *   GET  /teacher/refresh
 *   POST /teacher/activity
 */
@RestController
@RequestMapping("/teacher")
@RequiredArgsConstructor
public class TeacherController {

    private final TeacherAuthService teacherAuthService;
    private final TeacherService teacherService;

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(
            @RequestBody LoginRequest request,
            HttpServletResponse response) {
        return teacherAuthService.login(request.getEmail(), request.getPassword(), response);
    }

    @GetMapping("/refresh")
    public ResponseEntity<Map<String, Object>> refresh(
            HttpServletRequest request,
            HttpServletResponse response) {
        return teacherAuthService.refresh(request, response);
    }

    @PostMapping("/activity")
    public ResponseEntity<Map<String, Object>> createActivity(
            @RequestBody CreateActivityRequest request,
            Authentication authentication) {
        return teacherService.createActivity(authentication.getName(), request);
    }

    @GetMapping("/activities")
    public ResponseEntity<Map<String, Object>> getActivities(Authentication authentication) {
        return teacherService.getActivities(authentication.getName());
    }

    @GetMapping("/activity/{slug}")
    public ResponseEntity<Map<String, Object>> getActivity(@PathVariable String slug, Authentication authentication) {
        return teacherService.getActivity(authentication.getName(), slug);
    }

    @PutMapping("/activity/{slug}")
    public ResponseEntity<Map<String, Object>> updateActivity(
            @PathVariable String slug,
            @RequestBody CreateActivityRequest request,
            Authentication authentication) {
        return teacherService.updateActivity(authentication.getName(), slug, request);
    }

    @DeleteMapping("/activity/{slug}")
    public ResponseEntity<Map<String, Object>> deleteActivity(@PathVariable String slug, Authentication authentication) {
        return teacherService.deleteActivity(authentication.getName(), slug);
    }

    @PatchMapping("/submission/{submissionId}")
    public ResponseEntity<Map<String, Object>> reviewSubmission(
            @PathVariable Long submissionId,
            @RequestBody ReviewRequest request,
            Authentication authentication) {
        return teacherService.reviewSubmission(authentication.getName(), submissionId, request);
    }
}
