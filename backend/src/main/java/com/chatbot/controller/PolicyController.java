package com.chatbot.controller;

import com.chatbot.dto.PolicyResponse;
import com.chatbot.service.PolicyService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST API for managing course policy documents (syllabus, modules, etc.).
 * Provides endpoints to retrieve cached policies and sync from Canvas.
 */
@RestController
@RequestMapping("/api/policies")
@CrossOrigin(origins = "*")
public class PolicyController {

    private final PolicyService policyService;

    public PolicyController(PolicyService policyService) {
        this.policyService = policyService;
    }

    /**
     * Returns all cached policy documents for a specific course by Canvas course ID.
     * If no policies exist in cache, returns empty list.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of policy documents
     */
    @GetMapping("/course/{canvasCourseId}")
    public List<PolicyResponse> getCoursePolicies(@PathVariable Long canvasCourseId) {
        return policyService.getCoursePoliciesByCanvasId(canvasCourseId);
    }

    /**
     * Fetches policy information from Canvas API and stores/updates it in the database.
     * This includes syllabus and module information.
     * Returns the updated policy documents after synchronization.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of synchronized policy documents
     */
    @PostMapping("/course/{canvasCourseId}/sync")
    public List<PolicyResponse> syncCoursePolicies(@PathVariable Long canvasCourseId) {
        return policyService.syncPoliciesFromCanvas(canvasCourseId);
    }
}
