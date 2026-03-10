package com.chatbot.dto;

public record ChatTranscriptMessage(
        Long id,
        String role,
        String content,
        String createdAt
) {
}
