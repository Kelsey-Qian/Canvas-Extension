package com.chatbot.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Provides a lightweight health endpoint for local development and containers.
 */
@RestController
public class HealthController {

    /**
     * Returns a simple status payload confirming the backend is reachable.
     *
     * @return static health information about the backend process
     */
    @GetMapping("/api/health")
    public ResponseEntity<Map<String, String>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "ok",
                "message", "Backend is running",
                "backend", "spring-boot",
                "database", "mysql"
        ));
    }
}
