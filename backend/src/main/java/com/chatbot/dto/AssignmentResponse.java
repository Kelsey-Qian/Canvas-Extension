package com.chatbot.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Response payload for course assignments.
 */
public record AssignmentResponse(
    Long id,
    Long courseId,
    Long canvasAssignmentId,
    String title,
    String description,
    LocalDateTime dueAt,
    BigDecimal pointsPossible,
    String submissionStatus,
    String htmlUrl,
    String rubricJson
) {}
