package com.chatbot.dto;

public record CourseResponse(
        Long id,
        Long canvasCourseId,
        String name,
        String courseCode,
        String termName
) {
}
