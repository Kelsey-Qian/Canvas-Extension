package com.chatbot.dto;

import java.time.LocalDateTime;

/**
 * Response payload for course policy documents (syllabus, module information, etc.).
 */
public record PolicyResponse(
    Long id,
    Long courseId,
    String sourceType,
    String sourceIdentifier,
    String title,
    String contentText,
    String sourceUrl,
    LocalDateTime lastSynced
) {}
