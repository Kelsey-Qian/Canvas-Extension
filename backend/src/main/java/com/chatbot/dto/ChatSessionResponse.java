package com.chatbot.dto;

import java.util.List;

/**
 * Response payload describing a stored chat session and its transcript.
 */
public record ChatSessionResponse(
        Long threadId,        // Conversation thread ID
        String title,         // Session title
        Long courseId,        // Canvas course context
        String pageUrl,       // Canvas page URL
        String contextType,   // Canvas page type
        List<ChatTranscriptMessage> messages  // Full conversation history
) {
}
