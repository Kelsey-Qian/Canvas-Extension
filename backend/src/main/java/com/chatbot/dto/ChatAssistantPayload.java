package com.chatbot.dto;

/**
 * Structured machine-readable payload for assistant draft responses.
 */
public record ChatAssistantPayload(
        String type,
        String subject,
        String title,
        String body,
        ChatAssistantRecipient recipient,
        ChatAssistantCourse course
) {
}
