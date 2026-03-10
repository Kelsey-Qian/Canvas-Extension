package com.chatbot.dto;

public record ReminderResponse(
        Long deliveryId,
        String channel,
        String scheduledFor,
        Long todoId,
        String todoTitle,
        String dueAt,
        String courseName,
        String status
) {
}
