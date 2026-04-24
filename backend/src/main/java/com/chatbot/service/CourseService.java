package com.chatbot.service;

import com.chatbot.dto.CourseContactInfoResponse;
import com.chatbot.dto.CourseContactPersonResponse;
import com.chatbot.dto.CourseResponse;
import com.chatbot.entity.Course;
import com.chatbot.model.CanvasCourse;
import com.chatbot.model.CanvasTab;
import com.chatbot.repository.CourseDocumentRepository;
import com.chatbot.repository.CourseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Manages locally cached course records and Canvas synchronization.
 */
@Service
public class CourseService {
    private static final String MISSING_CONTACT_VALUE = "__NULL_CONTACT__";
    private static final String PIAZZA_KEYWORD = "piazza";

    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final CanvasService canvasService;
    private final PolicyService policyService;

    public CourseService(
            CourseRepository courseRepository,
            CourseDocumentRepository courseDocumentRepository,
            CanvasService canvasService,
            PolicyService policyService
    ) {
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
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
            syncPiazzaMetadata(course, remoteCourse.id());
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

        if (shouldSyncContactMetadata(course)) {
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
                course.getTermName(),
                course.getPiazzaEnabled(),
                course.getPiazzaCanvasUrl()
        );
    }

    private CourseContactInfoResponse toContactInfoResponse(Course course) {
        List<CourseContactPersonResponse> instructors = buildContacts(
                course.getInstructorName(),
                course.getInstructorEmail()
        );
        List<CourseContactPersonResponse> tas = buildContacts(
                course.getTaName(),
                course.getTaEmail()
        );

        CourseContactPersonResponse primaryInstructor = firstContact(instructors);
        CourseContactPersonResponse primaryTa = firstContact(tas);
        String primaryInstructorName = primaryInstructor != null ? primaryInstructor.name() : null;
        String primaryInstructorEmail = primaryInstructor != null ? primaryInstructor.email() : null;
        String primaryTaName = primaryTa != null ? primaryTa.name() : null;
        String primaryTaEmail = primaryTa != null ? primaryTa.email() : null;
        String primaryContactEmail = firstNonBlank(primaryInstructorEmail, primaryTaEmail);
        if (primaryContactEmail == null) {
            primaryContactEmail = firstAnyContactEmail(instructors, tas);
        }

        return new CourseContactInfoResponse(
                course.getId(),
                course.getCanvasCourseId(),
                course.getCourseName(),
                primaryInstructorName,
                primaryInstructorEmail,
                primaryTaName,
                primaryTaEmail,
                primaryContactEmail,
                course.getPreferredContactMethod(),
                course.getPreferredContactNotes(),
                determineRecommendedComposeTarget(primaryContactEmail, course.getPreferredContactMethod()),
                instructors,
                tas
        );
    }

    private void syncPiazzaMetadata(Course course, Long canvasCourseId) {
        List<CanvasTab> courseTabs = canvasService.getCourseTabs(canvasCourseId);
        CanvasTab piazzaTab = courseTabs.stream()
                .filter(this::isPiazzaTab)
                .findFirst()
                .orElse(null);

        course.setPiazzaEnabled(piazzaTab != null);
        course.setPiazzaCanvasUrl(piazzaTab != null ? normalize(piazzaTab.htmlUrl()) : null);
        course.setPiazzaLastSynced(LocalDateTime.now());
    }

    private boolean isPiazzaTab(CanvasTab tab) {
        if (tab == null) {
            return false;
        }

        String combinedText = String.join(
                " ",
                defaultString(tab.id()),
                defaultString(tab.label()),
                defaultString(tab.type()),
                defaultString(tab.htmlUrl())
        ).toLowerCase(Locale.ROOT);

        return combinedText.contains(PIAZZA_KEYWORD);
    }

    private boolean hasContactMetadata(Course course) {
        return course.getInstructorName() != null
                || firstNonBlank(course.getInstructorEmail(), course.getTaEmail()) != null
                || course.getPreferredContactMethod() != null
                || course.getPreferredContactNotes() != null;
    }

    private boolean shouldSyncContactMetadata(Course course) {
        if (!hasContactMetadata(course)) {
            return true;
        }

        boolean hasPolicyDocuments = !courseDocumentRepository.findByCourse(course).isEmpty();
        if (!hasPolicyDocuments) {
            return true;
        }

        boolean hasAnyEmail = firstNonBlank(course.getInstructorEmail(), course.getTaEmail()) != null;
        boolean hasContactGuidance = firstNonBlank(
                course.getPreferredContactMethod(),
                course.getPreferredContactNotes()
        ) != null;

        return !hasAnyEmail && !hasContactGuidance;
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

    private List<CourseContactPersonResponse> buildContacts(String joinedNames, String joinedEmails) {
        List<String> names = splitMultiValue(joinedNames);
        List<String> emails = splitMultiValue(joinedEmails);
        int maxSize = Math.max(names.size(), emails.size());

        List<CourseContactPersonResponse> contacts = new ArrayList<>();
        for (int index = 0; index < maxSize; index++) {
            String name = index < names.size() ? names.get(index) : null;
            String email = index < emails.size() ? emails.get(index) : null;
            if ((name == null || name.isBlank()) && (email == null || email.isBlank())) {
                continue;
            }
            contacts.add(new CourseContactPersonResponse(name, email));
        }

        return contacts;
    }

    private List<String> splitMultiValue(String value) {
        if (value == null || value.isBlank()) {
            return List.of();
        }

        String[] pieces = value.split("\\R", -1);
        List<String> parsedValues = new ArrayList<>(pieces.length);
        for (String piece : pieces) {
            String trimmed = piece.trim();
            if (trimmed.isBlank() || MISSING_CONTACT_VALUE.equals(trimmed)) {
                parsedValues.add(null);
            } else {
                parsedValues.add(trimmed);
            }
        }

        while (!parsedValues.isEmpty() && parsedValues.get(parsedValues.size() - 1) == null) {
            parsedValues.remove(parsedValues.size() - 1);
        }

        return parsedValues;
    }

    private CourseContactPersonResponse firstContact(List<CourseContactPersonResponse> contacts) {
        return contacts.stream()
                .filter(contact ->
                        (contact.name() != null && !contact.name().isBlank())
                                || (contact.email() != null && !contact.email().isBlank())
                )
                .findFirst()
                .orElse(null);
    }

    private String firstAnyContactEmail(List<CourseContactPersonResponse>... contactLists) {
        for (List<CourseContactPersonResponse> contacts : contactLists) {
            String email = contacts.stream()
                    .map(CourseContactPersonResponse::email)
                    .filter(value -> value != null && !value.isBlank())
                    .findFirst()
                    .orElse(null);
            if (email != null) {
                return email;
            }
        }
        return null;
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }

        String trimmed = value.trim();
        return trimmed.isBlank() ? null : trimmed;
    }

    private String defaultString(String value) {
        return value == null ? "" : value;
    }
}
