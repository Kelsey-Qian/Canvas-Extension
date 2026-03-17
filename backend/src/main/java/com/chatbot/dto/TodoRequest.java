package com.chatbot.dto;

/**
 * Request payload used to create a custom todo item.
 */
public record TodoRequest(
        String title,
        String details,
        Long courseId,
        String priority,
        String dueAt,
        boolean reminderEnabled
) {
}
