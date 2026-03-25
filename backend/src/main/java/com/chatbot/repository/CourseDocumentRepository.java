package com.chatbot.repository;

import com.chatbot.entity.Course;
import com.chatbot.entity.CourseDocument;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Repository for course policy documents (syllabus, modules, etc.).
 */
public interface CourseDocumentRepository extends JpaRepository<CourseDocument, Long> {
    /**
     * Finds all documents for a specific course.
     *
     * @param course The course entity
     * @return List of course documents
     */
    List<CourseDocument> findByCourse(Course course);

    /**
     * Finds a document by course, source type, and source identifier.
     *
     * @param course The course entity
     * @param sourceType The type of document (e.g., "syllabus", "module")
     * @param sourceIdentifier The identifier for the source (e.g., module ID)
     * @return Optional containing the document if found
     */
    Optional<CourseDocument> findByCourseAndSourceTypeAndSourceIdentifier(
        Course course,
        String sourceType,
        String sourceIdentifier
    );

    /**
     * Finds all documents of a specific type for a course.
     *
     * @param course The course entity
     * @param sourceType The type of document
     * @return List of course documents
     */
    List<CourseDocument> findByCourseAndSourceType(Course course, String sourceType);
}
