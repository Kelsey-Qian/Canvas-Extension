package com.chatbot.service;

import com.chatbot.dto.PolicyResponse;
import com.chatbot.entity.Course;
import com.chatbot.entity.CourseDocument;
import com.chatbot.model.CanvasModule;
import com.chatbot.model.CanvasModuleItem;
import com.chatbot.model.CanvasPage;
import com.chatbot.model.CanvasSyllabus;
import com.chatbot.repository.CourseDocumentRepository;
import com.chatbot.repository.CourseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Manages course policy documents including syllabus and module information.
 * Handles fetching from Canvas API and caching in local database.
 */
@Service
public class PolicyService {

    private final CourseDocumentRepository courseDocumentRepository;
    private final CourseRepository courseRepository;
    private final CanvasService canvasService;
    private final CourseContactInfoExtractor courseContactInfoExtractor;

    public PolicyService(
        CourseDocumentRepository courseDocumentRepository,
        CourseRepository courseRepository,
        CanvasService canvasService,
        CourseContactInfoExtractor courseContactInfoExtractor
    ) {
        this.courseDocumentRepository = courseDocumentRepository;
        this.courseRepository = courseRepository;
        this.canvasService = canvasService;
        this.courseContactInfoExtractor = courseContactInfoExtractor;
    }

    /**
     * Returns all cached policy documents for a specific course.
     *
     * @param courseId The local course ID
     * @return List of policy response payloads
     */
    @Transactional(readOnly = true)
    public List<PolicyResponse> getCoursePolicies(Long courseId) {
        Course course = courseRepository.findById(courseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + courseId));

        return courseDocumentRepository.findByCourse(course)
            .stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Returns all cached policy documents for a specific course by Canvas course ID.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of policy response payloads
     */
    @Transactional(readOnly = true)
    public List<PolicyResponse> getCoursePoliciesByCanvasId(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        return courseDocumentRepository.findByCourse(course)
            .stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Fetches policy information (syllabus and modules) from Canvas API
     * and stores/updates it in the local database.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of updated policy documents
     */
    @Transactional
    public List<PolicyResponse> syncPoliciesFromCanvas(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        // Sync syllabus
        syncSyllabus(course, canvasCourseId);

        // Sync modules
        syncModules(course, canvasCourseId);

        // Extract contact metadata from the refreshed policy documents.
        refreshCourseContactInfo(course);

        return getCoursePolicies(course.getId());
    }

    /**
     * Recomputes stored course contact details from cached policy documents.
     */
    @Transactional
    public void refreshCourseContactInfo(Course course) {
        List<CourseDocument> documents = courseDocumentRepository.findByCourse(course);
        CourseContactExtractionResult extracted = courseContactInfoExtractor.extract(documents);

        if (!extracted.hasAnyValue()) {
            return;
        }

        course.setInstructorName(firstNonBlank(extracted.instructorName(), course.getInstructorName()));
        course.setInstructorEmail(firstNonBlank(extracted.instructorEmail(), course.getInstructorEmail()));
        course.setTaName(firstNonBlank(extracted.taName(), course.getTaName()));
        course.setTaEmail(firstNonBlank(extracted.taEmail(), course.getTaEmail()));
        course.setPreferredContactMethod(
                firstNonBlank(extracted.preferredContactMethod(), course.getPreferredContactMethod())
        );
        course.setPreferredContactNotes(
                firstNonBlank(extracted.preferredContactNotes(), course.getPreferredContactNotes())
        );

        courseRepository.save(course);
    }

    /**
     * Fetches and stores syllabus information from Canvas.
     */
    private void syncSyllabus(Course course, Long canvasCourseId) {
        CanvasSyllabus syllabus = canvasService.getCourseSyllabus(canvasCourseId);
        if (syllabus == null || syllabus.syllabusBody() == null || syllabus.syllabusBody().isEmpty()) {
            System.out.println("No syllabus found for course: " + canvasCourseId);
            return;
        }

        CourseDocument document = courseDocumentRepository
            .findByCourseAndSourceTypeAndSourceIdentifier(course, "syllabus", canvasCourseId.toString())
            .orElseGet(CourseDocument::new);

        document.setCourse(course);
        document.setSourceType("syllabus");
        document.setSourceIdentifier(canvasCourseId.toString());
        document.setTitle(course.getCourseName() + " - Syllabus");
        document.setContentText(syllabus.syllabusBody());
        document.setSourceUrl(null);
        document.setLastSynced(LocalDateTime.now());

        courseDocumentRepository.save(document);
    }

    /**
     * Keywords to identify policy-related content in module items.
     */
    private static final List<String> POLICY_KEYWORDS = Arrays.asList(
        "policy", "policies", "syllabus", "grading", "attendance",
        "late work", "plagiarism", "academic honesty", "academic integrity",
        "cheating", "collaboration", "deadline", "extension", "submission",
        "late submission", "makeup", "regrade"
    );

    /**
     * Fetches and stores policy-related pages from module items.
     * Only processes Page-type items with policy-related keywords in their titles.
     */
    private void syncModules(Course course, Long canvasCourseId) {
        List<CanvasModule> modules = canvasService.getCourseModules(canvasCourseId);

        for (CanvasModule module : modules) {
            if (module.items() == null || module.items().isEmpty()) {
                continue;
            }

            // Filter module items for policy-related pages
            for (CanvasModuleItem item : module.items()) {
                if (isPolicyRelatedPage(item)) {
                    syncPolicyPage(course, canvasCourseId, item);
                }
            }
        }
    }

    /**
     * Checks if a module item is a policy-related page based on title keywords.
     */
    private boolean isPolicyRelatedPage(CanvasModuleItem item) {
        // Only process Page type items
        if (!"Page".equalsIgnoreCase(item.type())) {
            return false;
        }

        // Check if title contains any policy-related keywords
        String title = item.title();
        if (title == null) {
            return false;
        }

        String lowerTitle = title.toLowerCase(Locale.ROOT);
        return POLICY_KEYWORDS.stream()
            .anyMatch(lowerTitle::contains);
    }

    /**
     * Fetches page content from Canvas and stores it as a policy document.
     */
    private void syncPolicyPage(Course course, Long canvasCourseId, CanvasModuleItem item) {
        if (item.pageUrl() == null) {
            System.out.println("No page URL for item: " + item.title());
            return;
        }

        CanvasPage page = canvasService.getCoursePage(canvasCourseId, item.pageUrl());
        if (page == null || page.body() == null || page.body().isEmpty()) {
            System.out.println("No content found for page: " + item.title());
            return;
        }

        String identifier = "page_" + (page.pageId() != null ? page.pageId() : item.pageUrl());
        CourseDocument document = courseDocumentRepository
            .findByCourseAndSourceTypeAndSourceIdentifier(course, "policy_page", identifier)
            .orElseGet(CourseDocument::new);

        document.setCourse(course);
        document.setSourceType("policy_page");
        document.setSourceIdentifier(identifier);
        document.setTitle(page.title());
        document.setContentText(page.body());
        document.setSourceUrl(page.htmlUrl());
        document.setLastSynced(LocalDateTime.now());

        courseDocumentRepository.save(document);
        System.out.println("Synced policy page: " + page.title());
    }

    /**
     * Converts a CourseDocument entity to a PolicyResponse DTO.
     */
    private PolicyResponse toResponse(CourseDocument document) {
        return new PolicyResponse(
            document.getId(),
            document.getCourse().getId(),
            document.getSourceType(),
            document.getSourceIdentifier(),
            document.getTitle(),
            document.getContentText(),
            document.getSourceUrl(),
            document.getLastSynced()
        );
    }

    private String firstNonBlank(String primary, String fallback) {
        return primary != null && !primary.isBlank() ? primary : fallback;
    }
}
