package com.chatbot.dto;

/**
 * Request payload used to create a chat message or continue an existing
 * session.
 */
public record ChatRequest(
        Long sessionId,
        Long courseId,
        String title,
        String pageUrl,
        String contextType,
        String message
) {
}
