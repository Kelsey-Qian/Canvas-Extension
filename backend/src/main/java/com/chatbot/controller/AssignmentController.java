package com.chatbot.controller;

import com.chatbot.dto.AssignmentResponse;
import com.chatbot.service.AssignmentService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST API for managing course assignments.
 * Provides endpoints to retrieve cached assignments and sync from Canvas.
 */
@RestController
@RequestMapping("/api/assignments")
@CrossOrigin(origins = "*")
public class AssignmentController {

    private final AssignmentService assignmentService;

    public AssignmentController(AssignmentService assignmentService) {
        this.assignmentService = assignmentService;
    }

    /**
     * Returns all cached assignments for a specific course by Canvas course ID.
     * If no assignments exist in cache, returns empty list.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of assignments
     */
    @GetMapping("/course/{canvasCourseId}")
    public List<AssignmentResponse> getCourseAssignments(@PathVariable Long canvasCourseId) {
        return assignmentService.getCourseAssignmentsByCanvasId(canvasCourseId);
    }

    /**
     * Fetches assignments from Canvas API and stores/updates them in the database.
     * Returns the updated assignments after synchronization.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of synchronized assignments
     */
    @PostMapping("/course/{canvasCourseId}/sync")
    public List<AssignmentResponse> syncCourseAssignments(@PathVariable Long canvasCourseId) {
        return assignmentService.syncAssignmentsFromCanvas(canvasCourseId);
    }
}
