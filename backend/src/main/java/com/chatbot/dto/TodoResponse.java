package com.chatbot.dto;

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
