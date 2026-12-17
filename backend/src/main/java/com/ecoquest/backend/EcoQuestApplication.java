package com.ecoquest.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * EcoQuest Backend – Main Application Entry Point
 *
 * EcoQuest is a Gamified Environmental Education and Action Platform.
 * This backend serves the REST API for Student, Teacher, and Admin accounts.
 */
@SpringBootApplication
public class EcoQuestApplication {

    public static void main(String[] args) {
        SpringApplication.run(EcoQuestApplication.class, args);
    }
}
