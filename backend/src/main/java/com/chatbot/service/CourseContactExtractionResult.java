package com.chatbot.service;

/**
 * Structured course contact metadata parsed from syllabus and policy content.
 */
public record CourseContactExtractionResult(
        String instructorName,
        String instructorEmail,
        String taName,
        String taEmail,
        String preferredContactMethod,
        String preferredContactNotes
) {
    public boolean hasAnyValue() {
        return notBlank(instructorName)
                || notBlank(instructorEmail)
                || notBlank(taName)
                || notBlank(taEmail)
                || notBlank(preferredContactMethod)
                || notBlank(preferredContactNotes);
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}
