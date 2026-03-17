package com.chatbot.dto;

/**
 * Response payload for reminder deliveries surfaced to the client.
 *
 * @param deliveryId id of this reminder delivery entry
 * @param channel channel used for this reminder, such as popup or email
 * @param scheduledFor time when this reminder is supposed to appear
 * @param todoId id of the related todo item
 * @param todoTitle title of the related todo item
 * @param dueAt due time of the related todo item
 * @param courseName course name shown with the todo item
 * @param status current state of this reminder entry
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
