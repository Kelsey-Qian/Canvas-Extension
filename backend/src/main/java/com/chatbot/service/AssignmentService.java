package com.chatbot.service;

import com.chatbot.dto.AssignmentResponse;
import com.chatbot.entity.Assignment;
import com.chatbot.entity.Course;
import com.chatbot.model.CanvasAssignment;
import com.chatbot.repository.AssignmentRepository;
import com.chatbot.repository.CourseRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * Manages course assignments including fetching from Canvas API and caching in local database.
 */
@Service
public class AssignmentService {

    private static final Logger log = LoggerFactory.getLogger(AssignmentService.class);

    private final AssignmentRepository assignmentRepository;
    private final CourseRepository courseRepository;
    private final CanvasService canvasService;
    private final ObjectMapper objectMapper;

    public AssignmentService(
        AssignmentRepository assignmentRepository,
        CourseRepository courseRepository,
        CanvasService canvasService,
        ObjectMapper objectMapper
    ) {
        this.assignmentRepository = assignmentRepository;
        this.courseRepository = courseRepository;
        this.canvasService = canvasService;
        this.objectMapper = objectMapper;
    }

    /**
     * Returns all cached assignments for a specific course.
     *
     * @param courseId The local course ID
     * @return List of assignment response payloads
     */
    @Transactional(readOnly = true)
    public List<AssignmentResponse> getCourseAssignments(Long courseId) {
        return assignmentRepository.findByCourseIdOrderByDueAtAsc(courseId)
            .stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Returns all cached assignments for a specific course by Canvas course ID.
     * Automatically syncs from Canvas if data is older than 2 weeks or if no data exists.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of assignment response payloads
     */
    @Transactional
    public List<AssignmentResponse> getCourseAssignmentsByCanvasId(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        List<Assignment> assignments = assignmentRepository.findByCourseIdOrderByDueAtAsc(course.getId());

        // Auto-sync if no data exists or if data is older than 2 weeks
        if (shouldAutoSync(assignments)) {
            System.out.println("Auto-syncing assignments for course " + canvasCourseId + " (data is stale or missing)");
            return syncAssignmentsFromCanvas(canvasCourseId);
        }

        return assignments.stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Checks if assignments should be auto-synced.
     * Returns true if no assignments exist or if any assignment is older than 2 weeks.
     */
    private boolean shouldAutoSync(List<Assignment> assignments) {
        if (assignments == null || assignments.isEmpty()) {
            return true;
        }

        LocalDateTime twoWeeksAgo = LocalDateTime.now().minusWeeks(2);

        // Check if any assignment has updatedAt older than 2 weeks
        return assignments.stream()
            .anyMatch(assignment -> assignment.getUpdatedAt() == null || assignment.getUpdatedAt().isBefore(twoWeeksAgo));
    }

    /**
     * Fetches assignments from Canvas API and stores/updates them in the local database.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of updated assignments
     */
    @Transactional
    public List<AssignmentResponse> syncAssignmentsFromCanvas(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        List<CanvasAssignment> canvasAssignments = canvasService.getAssignments(canvasCourseId);

        for (CanvasAssignment canvasAssignment : canvasAssignments) {
            syncAssignment(course, canvasAssignment);
        }

        return getCourseAssignments(course.getId());
    }

    /**
     * Syncs a single assignment from Canvas to local database.
     */
    private void syncAssignment(Course course, CanvasAssignment canvasAssignment) {
        // Find existing assignment or create new one
        Assignment assignment = assignmentRepository.findByCourseIdOrderByDueAtAsc(course.getId())
            .stream()
            .filter(a -> a.getCanvasAssignmentId().equals(canvasAssignment.id()))
            .findFirst()
            .orElseGet(Assignment::new);

        assignment.setCourse(course);
        assignment.setCanvasAssignmentId(canvasAssignment.id());
        assignment.setTitle(canvasAssignment.name());
        assignment.setDescription(canvasAssignment.description());

        // Parse due date
        if (canvasAssignment.dueAt() != null && !canvasAssignment.dueAt().isEmpty()) {
            try {
                ZonedDateTime zonedDateTime = ZonedDateTime.parse(canvasAssignment.dueAt());
                assignment.setDueAt(zonedDateTime.toLocalDateTime());
            } catch (Exception e) {
                log.warn("Failed to parse due date for assignment: {}", canvasAssignment.name());
            }
        }

        assignment.setPointsPossible(canvasAssignment.pointsPossible());
        assignment.setHtmlUrl(canvasAssignment.htmlUrl());

        // Determine submission status
        String submissionStatus = canvasAssignment.hasSubmittedSubmissions() != null
            && canvasAssignment.hasSubmittedSubmissions() ? "submitted" : "not_submitted";
        assignment.setSubmissionStatus(submissionStatus);

        // Save rubric as JSON string
        if (canvasAssignment.rubric() != null) {
            try {
                String rubricJson = objectMapper.writeValueAsString(canvasAssignment.rubric());
                assignment.setRubricJson(rubricJson);
            } catch (Exception e) {
                log.warn("Failed to serialize rubric for assignment: {}", canvasAssignment.name(), e);
            }
        }

        assignmentRepository.save(assignment);
        log.debug("Synced assignment: {}", canvasAssignment.name());
    }

    /**
     * Converts an Assignment entity to an AssignmentResponse DTO.
     */
    private AssignmentResponse toResponse(Assignment assignment) {
        return new AssignmentResponse(
            assignment.getId(),
            assignment.getCourse().getId(),
            assignment.getCanvasAssignmentId(),
            assignment.getTitle(),
            assignment.getDescription(),
            assignment.getDueAt(),
            assignment.getPointsPossible(),
            assignment.getSubmissionStatus(),
            assignment.getHtmlUrl(),
            assignment.getRubricJson()
        );
    }
}
