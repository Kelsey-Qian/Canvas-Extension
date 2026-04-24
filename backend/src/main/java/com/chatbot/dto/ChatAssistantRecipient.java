package com.chatbot.dto;

/**
 * Recipient metadata attached to structured email draft payloads.
 */
public record ChatAssistantRecipient(
        String name,
        String email,
        String role
) {
}
