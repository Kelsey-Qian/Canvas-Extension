package com.chatbot.dto;

/**
 * Response payload for one teaching-team contact option.
 */
public record CourseContactPersonResponse(
        String name,
        String email
) {
}
