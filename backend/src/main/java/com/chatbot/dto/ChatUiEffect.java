package com.chatbot.dto;

/**
 * Structured UI update metadata returned alongside chat responses.
 */
public record ChatUiEffect(
        String target,
        String action
) {
}
