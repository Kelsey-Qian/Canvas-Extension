package com.chatbot.dto;

public record ChatRequest(
        Long sessionId,
        Long courseId,
        String title,
        String pageUrl,
        String contextType,
        String message
) {
}
