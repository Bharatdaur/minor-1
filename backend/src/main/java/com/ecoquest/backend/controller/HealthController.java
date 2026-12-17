package com.ecoquest.backend.controller;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * HealthController – Phase 1 Verification Controller
 *
 * Provides two endpoints:
 *   GET /health        – Verifies the Spring Boot application is running.
 *   GET /health/db     – Verifies the PostgreSQL (Supabase) connection is alive.
 *
 * These endpoints are permitted without authentication (see SecurityConfig).
 */
@RestController
@RequestMapping("/health")
public class HealthController {

    @Autowired
    private DataSource dataSource;

    /**
     * Basic health check – confirms the application is running.
     */
    @GetMapping
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("status", "UP");
        response.put("application", "EcoQuest Backend");
        response.put("timestamp", LocalDateTime.now().toString());
        response.put("message", "EcoQuest backend is running successfully.");
        return ResponseEntity.ok(response);
    }

    /**
     * Database connectivity check – runs a lightweight query against Supabase PostgreSQL.
     */
    @GetMapping("/db")
    public ResponseEntity<Map<String, Object>> dbCheck() {
        Map<String, Object> response = new LinkedHashMap<>();

        try (Connection connection = dataSource.getConnection();
             Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery("SELECT version()")) {

            if (rs.next()) {
                response.put("status", "UP");
                response.put("database", "PostgreSQL (Supabase)");
                response.put("version", rs.getString(1));
                response.put("timestamp", LocalDateTime.now().toString());
                response.put("message", "Database connection is healthy.");
                return ResponseEntity.ok(response);
            } else {
                response.put("status", "DOWN");
                response.put("message", "Query returned no results.");
                return ResponseEntity.status(503).body(response);
            }

        } catch (Exception ex) {
            response.put("status", "DOWN");
            response.put("error", ex.getMessage());
            response.put("timestamp", LocalDateTime.now().toString());
            return ResponseEntity.status(503).body(response);
        }
    }
}
