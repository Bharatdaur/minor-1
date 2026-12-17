package com.ecoquest.backend.controller;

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
}
