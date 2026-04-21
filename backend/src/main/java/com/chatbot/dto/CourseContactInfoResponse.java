package com.chatbot.dto;

/**
 * Response payload describing stored course contact details and how students
 * are expected to reach the teaching team.
 */
public record CourseContactInfoResponse(
        Long courseId,
        Long canvasCourseId,
        String courseName,
        String instructorName,
        String instructorEmail,
        String taName,
        String taEmail,
        String primaryContactEmail,
        String preferredContactMethod,
        String preferredContactNotes,
        String recommendedComposeTarget
) {
}
