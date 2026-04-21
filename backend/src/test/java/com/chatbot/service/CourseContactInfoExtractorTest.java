package com.chatbot.service;

import com.chatbot.entity.CourseDocument;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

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

        assertEquals("Jane Smith", result.instructorName());
        assertEquals("jsmith@wisc.edu", result.instructorEmail());
        assertEquals("Alex Johnson", result.taName());
        assertEquals("alex.johnson@wisc.edu", result.taEmail());
        assertEquals("piazza", result.preferredContactMethod());
        assertEquals(
                "Please post most course questions on Piazza before emailing the teaching team.",
                result.preferredContactNotes()
        );
    }
}
