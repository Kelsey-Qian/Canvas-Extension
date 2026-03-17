package com.chatbot.dto;

import java.util.List;

/**
 * Response payload describing a stored chat session and its transcript.
 */
public record ChatSessionResponse(
        Long sessionId,
        String title,
        Long courseId,
        String pageUrl,
        String contextType,
        List<ChatTranscriptMessage> messages
) {
}
