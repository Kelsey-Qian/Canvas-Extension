package com.chatbot.dto;

/**
 * Course metadata attached to structured Piazza draft payloads.
 */
public record ChatAssistantCourse(
        Long canvasCourseId,
        String courseName,
        String piazzaCanvasUrl
) {
}
