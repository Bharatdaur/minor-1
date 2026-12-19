package com.ecoquest.backend.config;

import com.ecoquest.backend.security.JwtAuthFilter;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

/**
 * SecurityConfig – Full Spring Security, CORS & RBAC configuration for EcoQuest Backend.
 *
 * Policy:
 *   - CORS enabled with credentials support for frontend origins (HTTP-only refresh_token cookies + Bearer JWT)
 *   - Stateless sessions (JWT-based, no HttpSession)
 *   - CSRF disabled (stateless REST API)
 *   - Public endpoints (no JWT required):
 *       GET  /health, GET /health/db
 *       POST /student/login, GET /student/refresh
 *       POST /teacher/login, GET /teacher/refresh
 *       POST /admin/login,   GET /admin/refresh
 *       POST /logout
 *       GET  /activity,      GET /activity/**
 *   - Student-only endpoints (ROLE_STUDENT):
 *       GET  /student/profile
 *       GET  /student/submissions
 *       POST /student/activity-submit/**
 *   - Teacher-only endpoints (ROLE_TEACHER):
 *       GET  /teacher/activities
 *       GET, POST, PUT, DELETE /teacher/activity
 *       PATCH /teacher/submission/**
 *   - Admin RBAC endpoints:
 *       POST/PUT /admin/create-admin    -> ROLE_ADMIN or ROLE_HR
 *       POST/PUT /admin/create-teacher  -> ROLE_ADMIN or ROLE_HR
 *       POST/PUT /admin/create-student  -> ROLE_ADMIN or ROLE_STUDENT_MANAGER
 *       GET /admin/admins, /admin/teachers, /admin/students -> same roles as the matching create-* route
 *   - Any logged-in account:
 *       GET /leaderboard
 */
@Configuration
@EnableWebSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;

    @Value("${cors.allowed-origin-patterns:http://localhost:*,http://127.0.0.1:*}")
    private String allowedOriginPatterns;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(AbstractHttpConfigurer::disable)
            // Spring's own /logout would answer before ours and leave the session alive
            .logout(AbstractHttpConfigurer::disable)
            .sessionManagement(session ->
                session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write("{\"error\":\"Unauthorized: Authentication is required.\"}");
                })
                .accessDeniedHandler((request, response, accessDeniedException) -> {
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write("{\"error\":\"Forbidden: You do not have permission to access this resource.\"}");
                })
            )
            .authorizeHttpRequests(auth -> auth
                // Allow CORS preflight requests
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()

                // Health check endpoints
                .requestMatchers("/health", "/health/db").permitAll()

                // Authentication endpoints
                .requestMatchers("/student/login", "/student/refresh").permitAll()
                .requestMatchers("/teacher/login", "/teacher/refresh").permitAll()
                .requestMatchers("/admin/login", "/admin/refresh").permitAll()

                // Ends whatever session the cookie stands for
                .requestMatchers(HttpMethod.POST, "/logout").permitAll()

                // Public Activity APIs
                .requestMatchers(HttpMethod.GET, "/activity", "/activity/**").permitAll()

                // AI Learning Assistant (personalized when JWT is sent; topic help for guests too)
                .requestMatchers(HttpMethod.POST, "/ai/chat").permitAll()

                // Student protected endpoints
                .requestMatchers(HttpMethod.GET, "/student/profile", "/student/submissions").hasRole("STUDENT")
                .requestMatchers(HttpMethod.POST, "/student/activity-submit/**").hasRole("STUDENT")

                // Teacher protected endpoints
                .requestMatchers("/teacher/activities", "/teacher/activity/**", "/teacher/submission/**").hasRole("TEACHER")

                // Admin RBAC endpoints
                .requestMatchers("/admin/create-admin", "/admin/admins").hasAnyRole("ADMIN", "HR")
                .requestMatchers("/admin/create-teacher", "/admin/teachers").hasAnyRole("ADMIN", "HR")
                .requestMatchers("/admin/create-student", "/admin/students").hasAnyRole("ADMIN", "STUDENT_MANAGER")

                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    /**
     * Configures CORS to allow React frontend apps to call APIs with
     * Authorization Bearer headers and HTTP-only refresh_token cookies.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        List<String> patterns = Arrays.stream(allowedOriginPatterns.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        config.setAllowedOriginPatterns(patterns);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setExposedHeaders(List.of("Authorization", "Set-Cookie"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }
}
