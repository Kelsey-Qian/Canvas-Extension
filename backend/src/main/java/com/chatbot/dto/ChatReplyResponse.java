package com.chatbot.dto;

import java.util.List;

/**
 * Response payload returned after a chat message is processed.
 */
public record ChatReplyResponse(
        Long sessionId,
        String answer,
        List<String> citations,
        List<ChatTranscriptMessage> messages
) {
}
