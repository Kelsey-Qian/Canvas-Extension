package com.chatbot.dto;

/**
 * Response payload for a locally cached Canvas course.
 */
public record CourseResponse(
        Long id,
        Long canvasCourseId,
        String name,
        String courseCode,
        String termName,
        Boolean piazzaEnabled,
        String piazzaCanvasUrl
) {
}
