package com.chatbot.service;

import com.chatbot.entity.CourseDocument;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class CourseContactInfoExtractorTest {

    private final CourseContactInfoExtractor extractor = new CourseContactInfoExtractor();

    @Test
    void extractsInstructorTaAndPreferredContactMethodFromPolicyDocuments() {
        CourseDocument syllabus = new CourseDocument();
        syllabus.setContentText("""
                <h2>Course Communication</h2>
                <p>Professor: Jane Smith (jsmith@wisc.edu)</p>
                <p>Teaching Assistant: Alex Johnson (alex.johnson@wisc.edu)</p>
                <p>Please post most course questions on Piazza before emailing the teaching team.</p>
                """);

        CourseContactExtractionResult result = extractor.extract(List.of(syllabus));

        assertEquals(1, result.instructors().size());
        assertEquals("Jane Smith", result.instructors().get(0).name());
        assertEquals("jsmith@wisc.edu", result.instructors().get(0).email());
        assertEquals(1, result.tas().size());
        assertEquals("Alex Johnson", result.tas().get(0).name());
        assertEquals("alex.johnson@wisc.edu", result.tas().get(0).email());
        assertEquals("piazza", result.preferredContactMethod());
        assertEquals(
                "Please post most course questions on Piazza before emailing the teaching team.",
                result.preferredContactNotes()
        );
    }

    @Test
    void ignoresScheduleTextThatMentionsTaButDoesNotIdentifyAPerson() {
        CourseDocument syllabus = new CourseDocument();
        syllabus.setContentText("""
                <h3>Instructors & Course Logistics</h3>
                <p>Instructors: Scott Swanson (scott.swanson@wisc.edu) and
                Mouna Kacem (ayaribenhadj@wisc.edu)</p>
                <p>Team meetings w/ TA: Final Demos</p>
                <p>Office Hours: Please refer to the Contacts page for details.</p>
                """);

        CourseContactExtractionResult result = extractor.extract(List.of(syllabus));

        assertEquals(0, result.tas().size());
        assertEquals(2, result.instructors().size());
        assertEquals("Scott Swanson", result.instructors().get(0).name());
        assertEquals("scott.swanson@wisc.edu", result.instructors().get(0).email());
        assertEquals("Mouna Kacem", result.instructors().get(1).name());
        assertEquals("ayaribenhadj@wisc.edu", result.instructors().get(1).email());
        assertNull(result.preferredContactMethod());
        assertNull(result.preferredContactNotes());
    }

    @Test
    void leavesPreferredContactNullWhenOnlyEmailAndOfficeHoursAreListed() {
        CourseDocument syllabus = new CourseDocument();
        syllabus.setContentText("""
                <p>Instructor: Jane Smith (jsmith@wisc.edu)</p>
                <p>Office Hours: Tuesdays 2-4 PM in CS 1234.</p>
                <p>Please refer to the Contacts page for more details.</p>
                """);

        CourseContactExtractionResult result = extractor.extract(List.of(syllabus));

        assertEquals(1, result.instructors().size());
        assertEquals("Jane Smith", result.instructors().get(0).name());
        assertEquals("jsmith@wisc.edu", result.instructors().get(0).email());
        assertNull(result.preferredContactMethod());
        assertNull(result.preferredContactNotes());
    }
}
