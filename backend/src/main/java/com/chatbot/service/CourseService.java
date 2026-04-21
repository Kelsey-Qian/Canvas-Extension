package com.chatbot.service;

import com.chatbot.dto.CourseContactInfoResponse;
import com.chatbot.dto.CourseResponse;
import com.chatbot.entity.Course;
import com.chatbot.model.CanvasCourse;
import com.chatbot.repository.CourseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Manages locally cached course records and Canvas synchronization.
 */
@Service
public class CourseService {

    private final CourseRepository courseRepository;
    private final CanvasService canvasService;
    private final PolicyService policyService;

    public CourseService(
            CourseRepository courseRepository,
            CanvasService canvasService,
            PolicyService policyService
    ) {
        this.courseRepository = courseRepository;
        this.canvasService = canvasService;
        this.policyService = policyService;
    }

    /**
     * Returns the locally cached courses ordered by name.
     *
     * @return course response payloads for the frontend
     */
    @Transactional(readOnly = true)
    public List<CourseResponse> getCourses() {
        return courseRepository.findAllByOrderByCourseNameAsc()
                .stream()
                .map(this::toResponse)
                .toList();
    }

    /**
     * Pulls active courses from Canvas and upserts them into the local cache.
     *
     * @return refreshed course list after synchronization
     */
    @Transactional
    public List<CourseResponse> syncCoursesFromCanvas() {
        List<CanvasCourse> remoteCourses = canvasService.getActiveCourses();
        for (CanvasCourse remoteCourse : remoteCourses) {
            Course course = courseRepository.findByCanvasCourseId(remoteCourse.id())
                    .orElseGet(Course::new);
            course.setCanvasCourseId(remoteCourse.id());
            course.setCourseName(remoteCourse.name());
            course.setCourseCode(remoteCourse.courseCode());
            course.setTermName("Canvas sync");
            course.setLastSynced(LocalDateTime.now());
            courseRepository.save(course);
        }
        return getCourses();
    }

    /**
     * Returns stored teaching-team contact details for a Canvas course.
     * Triggers a policy sync when no contact metadata has been extracted yet.
     */
    @Transactional
    public CourseContactInfoResponse getCourseContactInfoByCanvasId(Long canvasCourseId) {
        Course course = findOrSyncCourseByCanvasId(canvasCourseId);

        if (!hasContactMetadata(course)) {
            policyService.syncPoliciesFromCanvas(canvasCourseId);
            course = courseRepository.findByCanvasCourseId(canvasCourseId)
                    .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));
        } else {
            policyService.refreshCourseContactInfo(course);
            course = courseRepository.findById(course.getId())
                    .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));
        }

        return toContactInfoResponse(course);
    }

    /**
     * Resolves the local course row for a Canvas course, syncing courses first
     * when the local cache does not yet contain it.
     */
    @Transactional
    public Course findOrSyncCourseByCanvasId(Long canvasCourseId) {
        return courseRepository.findByCanvasCourseId(canvasCourseId)
                .orElseGet(() -> {
                    syncCoursesFromCanvas();
                    return courseRepository.findByCanvasCourseId(canvasCourseId)
                            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));
                });
    }

    /**
     * Converts a persisted course entity into the API response shape.
     */
    public CourseResponse toResponse(Course course) {
        return new CourseResponse(
                course.getId(),
                course.getCanvasCourseId(),
                course.getCourseName(),
                course.getCourseCode(),
                course.getTermName()
        );
    }

    private CourseContactInfoResponse toContactInfoResponse(Course course) {
        String primaryContactEmail = firstNonBlank(course.getInstructorEmail(), course.getTaEmail());

        return new CourseContactInfoResponse(
                course.getId(),
                course.getCanvasCourseId(),
                course.getCourseName(),
                course.getInstructorName(),
                course.getInstructorEmail(),
                course.getTaName(),
                course.getTaEmail(),
                primaryContactEmail,
                course.getPreferredContactMethod(),
                course.getPreferredContactNotes(),
                determineRecommendedComposeTarget(primaryContactEmail, course.getPreferredContactMethod())
        );
    }

    private boolean hasContactMetadata(Course course) {
        return firstNonBlank(course.getInstructorEmail(), course.getTaEmail()) != null
                || course.getPreferredContactMethod() != null
                || course.getPreferredContactNotes() != null;
    }

    private String determineRecommendedComposeTarget(String email, String preferredContactMethod) {
        if (preferredContactMethod == null || !"email".equalsIgnoreCase(preferredContactMethod)) {
            if (email == null) {
                return null;
            }
        }

        if (email != null && email.toLowerCase().endsWith(".edu")) {
            return "outlook";
        }

        return email == null ? null : "gmail";
    }

    private String firstNonBlank(String primary, String fallback) {
        if (primary != null && !primary.isBlank()) {
            return primary;
        }
        if (fallback != null && !fallback.isBlank()) {
            return fallback;
        }
        return null;
    }
}
