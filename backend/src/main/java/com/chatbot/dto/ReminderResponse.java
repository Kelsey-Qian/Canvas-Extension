package com.chatbot.dto;

/**
 * This response holds the reminder data sent back to the extension.
 *
 * Each field gives the extension enough information to show a popup reminder
 * and tell the user which todo item the reminder belongs to.
 *
 * @param deliveryId id of this reminder delivery entry.
 * @param channel channel used for this reminder, such as popup or email.
 * @param scheduledFor time when this reminder is supposed to appear.
 * @param todoId id of the related todo item.
 * @param todoTitle title of the related todo item.
 * @param dueAt due time of the related todo item.
 * @param courseName course name shown with the todo item.
 * @param status current state of this reminder entry.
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
