package com.chatbot.dto;

/**
 * Response payload for reminder deliveries surfaced to the client.
 */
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
