package com.chatbot.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/**
 * Converts common service-layer exceptions into consistent API responses.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    /**
     * Maps invalid client input to a 400 response.
     *
     * @param exception validation or request error raised by the backend
     * @return error payload describing the bad request
     */
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadRequest(IllegalArgumentException exception) {
        return ResponseEntity.badRequest().body(Map.of(
                "status", "error",
                "message", exception.getMessage()
        ));
    }

    /**
     * Maps illegal state failures to a 500 response.
     *
     * @param exception internal state error raised while serving a request
     * @return error payload describing the failure
     */
    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> handleIllegalState(IllegalStateException exception) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of(
                "status", "error",
                "message", exception.getMessage()
        ));
    }
}
