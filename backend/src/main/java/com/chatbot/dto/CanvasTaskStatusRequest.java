package com.chatbot.dto;

/**
 * Request payload used to persist completion state for Canvas-backed tasks.
 */
public record CanvasTaskStatusRequest(
        String title,
        String courseName,
        String dueAt,
        String url,
        boolean completed
) {
}
