package com.chatbot.dto;

import java.util.List;

/**
 * Response payload returned after a chat message is processed.
 */
public record ChatReplyResponse(
        Long threadId,        // Conversation thread ID (for subsequent messages)
        String answer,        // AI assistant's response
        List<String> citations,   // Source references
        List<ChatTranscriptMessage> messages,  // Full conversation history
        List<ChatUiEffect> uiEffects          // Structured UI update metadata
) {
}
