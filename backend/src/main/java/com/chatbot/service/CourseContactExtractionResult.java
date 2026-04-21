package com.chatbot.service;

import java.util.List;

/**
 * Structured course contact metadata parsed from syllabus and policy content.
 */
public record CourseContactExtractionResult(
        List<CourseContactPerson> instructors,
        List<CourseContactPerson> tas,
        String preferredContactMethod,
        String preferredContactNotes
) {
    public boolean hasAnyValue() {
        return hasContacts(instructors)
                || hasContacts(tas)
                || notBlank(preferredContactMethod)
                || notBlank(preferredContactNotes);
    }

    private static boolean hasContacts(List<CourseContactPerson> contacts) {
        return contacts != null && contacts.stream().anyMatch(
                contact -> contact != null
                        && (notBlank(contact.name()) || notBlank(contact.email()))
        );
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}
