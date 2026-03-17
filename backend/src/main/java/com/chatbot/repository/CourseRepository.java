package com.chatbot.repository;

import com.chatbot.entity.Course;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Repository for locally cached course records.
 */
public interface CourseRepository extends JpaRepository<Course, Long> {
    /**
     * Finds a course by its external Canvas identifier.
     *
     * @param canvasCourseId Canvas course identifier
     * @return matching local course when present
     */
    Optional<Course> findByCanvasCourseId(Long canvasCourseId);

    /**
     * Returns all courses ordered alphabetically for stable UI display.
     *
     * @return sorted course list
     */
    List<Course> findAllByOrderByCourseNameAsc();
}
