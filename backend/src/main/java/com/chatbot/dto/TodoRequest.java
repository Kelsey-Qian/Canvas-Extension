package com.chatbot.dto;

public record TodoRequest(
        String title,
        String details,
        Long courseId,
        String priority,
        String dueAt,
        boolean reminderEnabled
) {
}
