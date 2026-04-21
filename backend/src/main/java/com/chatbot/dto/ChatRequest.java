package com.chatbot.dto;

/**
 * Request payload used to create a chat message or continue an existing
 * conversation thread.
 */
public record ChatRequest(
        String threadId,      // LLM conversation thread ID (null = new conversation)
        Long courseId,        // Canvas course context
        String title,         // Session title (for new conversations)
        String pageUrl,       // Canvas page URL
        String contextType,   // Canvas page type (assignment, course, etc.)
        String message,       // User's message content
        String pageContext    // Current page DOM content (optional)
) {
}
