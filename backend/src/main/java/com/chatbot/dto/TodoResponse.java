package com.chatbot.dto;

/**
 * Response payload describing a todo item returned to the frontend.
 */
public record TodoResponse(
        Long id,
        String title,
        String details,
        String sourceType,
        String status,
        String priority,
        String dueAt,
        boolean reminderEnabled,
        Long courseId,
        String courseName,
        Long assignmentId
) {
}
