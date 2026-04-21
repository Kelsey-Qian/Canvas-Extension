package com.chatbot.repository;

import com.chatbot.entity.Assignment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Repository for course assignment records cached from Canvas.
 */
public interface AssignmentRepository extends JpaRepository<Assignment, Long> {
    /**
     * Returns assignments for a course ordered by due date.
     *
     * @param courseId local course identifier
     * @return assignments belonging to the course
     */
    List<Assignment> findByCourseIdOrderByDueAtAsc(Long courseId);

    /**
     * Finds one cached assignment by local course and remote Canvas identifier.
     *
     * @param courseId local course identifier
     * @param canvasAssignmentId Canvas assignment identifier
     * @return matching cached assignment when present
     */
    Optional<Assignment> findByCourseIdAndCanvasAssignmentId(Long courseId, Long canvasAssignmentId);
}
