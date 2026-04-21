package com.chatbot.service;

/**
 * A teaching-team contact that may have a name, an email, or both.
 */
public record CourseContactPerson(
        String name,
        String email
) {
}
