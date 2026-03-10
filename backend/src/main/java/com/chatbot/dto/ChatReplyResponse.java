package com.chatbot.dto;

import java.util.List;

public record ChatReplyResponse(
        Long sessionId,
        String answer,
        List<String> citations,
        List<ChatTranscriptMessage> messages
) {
}
