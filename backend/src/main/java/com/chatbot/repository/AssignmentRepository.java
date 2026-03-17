package com.chatbot.repository;

import com.chatbot.entity.Assignment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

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
}
