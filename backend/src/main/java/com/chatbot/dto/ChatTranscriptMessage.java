package com.chatbot.dto;

/**
 * Lightweight transcript entry returned as part of chat history responses.
 */
public record ChatTranscriptMessage(
        Long id,
        String role,
        String content,
        String createdAt,
        ChatAssistantPayload assistantPayload
) {
}
