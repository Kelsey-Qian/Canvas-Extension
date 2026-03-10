package com.chatbot.dto;

import java.util.List;

public record ChatSessionResponse(
        Long sessionId,
        String title,
        Long courseId,
        String pageUrl,
        String contextType,
        List<ChatTranscriptMessage> messages
) {
}
