package com.chatbot.service;

import com.chatbot.model.CanvasAssignment;
import com.chatbot.model.CanvasCourse;
import com.chatbot.model.CanvasModule;
import com.chatbot.model.CanvasModuleItem;
import com.chatbot.model.CanvasPage;
import com.chatbot.model.CanvasPageSummary;
import com.chatbot.model.CanvasSyllabus;
import com.chatbot.model.CanvasTab;
import com.chatbot.model.CanvasTeacher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class CanvasService {
    private static final String CANVAS_TOKEN_HEADER = "X-Canvas-Token";
    private static final String MISSING_TOKEN_SENTINEL = "ASKTAFORTOKEN";

    private static final Logger log = LoggerFactory.getLogger(CanvasService.class);

    private final RestTemplate restTemplate;

    @Value("${canvas.api.base-url}")
    private String baseUrl;

    @Value("${canvas.api.token}")
    private String token;

    public CanvasService(RestTemplateBuilder restTemplateBuilder) {
        this.restTemplate = restTemplateBuilder.build();
    }

    public List<CanvasCourse> getActiveCourses() {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock Canvas data because the real token is missing.");
            return List.of(
                    new CanvasCourse(1001L, "Software Engineering", "COMP SCI 506"),
                    new CanvasCourse(1002L, "Introduction to Algorithms", "COMP SCI 577"),
                    new CanvasCourse(1003L, "Artificial Intelligence", "COMP SCI 540")
            );
        }

        log.debug("Attempting to fetch courses from Canvas API...");
        String url = baseUrl + "/courses?enrollment_state=active";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasCourse>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasCourse>>() {}
            );

            List<CanvasCourse> courses = response.getBody();
            if (courses != null) {
                return courses.stream()
                        .filter(course -> course.name() != null)
                        .collect(Collectors.toList());
            }
        } catch (Exception e) {
            log.warn("Failed to fetch from Canvas", e);
        }

        return List.of();
    }

    /**
     * Fetches syllabus information for a specific course from Canvas API.
     *
     * @param courseId The Canvas course ID
     * @return CanvasSyllabus object containing syllabus body
     */
    public CanvasSyllabus getCourseSyllabus(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock syllabus data because the real token is missing.");
            return new CanvasSyllabus(
                    courseId,
                    "Mock Course",
                    "MOCK 101",
                    "<h2>Course Syllabus</h2><p>This is a mock syllabus for testing purposes.</p>"
            );
        }

        String url = baseUrl + "/courses/" + courseId + "?include[]=syllabus_body";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<CanvasSyllabus> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    CanvasSyllabus.class
            );

            return response.getBody();
        } catch (Exception e) {
            log.warn("Failed to fetch syllabus from Canvas", e);
            return null;
        }
    }

    /**
     * Fetches all modules for a specific course from Canvas API.
     *
     * @param courseId The Canvas course ID
     * @return List of CanvasModule objects
     */
    public List<CanvasModule> getCourseModules(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock module data because the real token is missing.");
            return List.of(
                    new CanvasModule(
                            1L,
                            "Week 1: Introduction",
                            null,
                            false,
                            false,
                            List.of(),
                            1,
                            3,
                            null,
                            null
                    )
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/modules?include[]=items";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasModule>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasModule>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch modules from Canvas", e);
            return List.of();
        }
    }

    /**
     * Fetches all module items for a specific module from Canvas API.
     *
     * @param courseId The Canvas course ID
     * @param moduleId The Canvas module ID
     * @return List of CanvasModuleItem objects
     */
    public List<CanvasModuleItem> getModuleItems(Long courseId, Long moduleId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock module item data because the real token is missing.");
            return List.of();
        }

        String url = baseUrl + "/courses/" + courseId + "/modules/" + moduleId + "/items";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasModuleItem>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasModuleItem>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch module items from Canvas", e);
            return List.of();
        }
    }

    /**
     * Fetches a specific page content from Canvas API.
     *
     * @param courseId The Canvas course ID
     * @param pageUrl The page URL identifier
     * @return CanvasPage object containing page content
     */
    public CanvasPage getCoursePage(Long courseId, String pageUrl) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock page data because the real token is missing.");
            return new CanvasPage(
                    1L,
                    pageUrl,
                    "Mock Policy Page",
                    "<h2>Mock Policy Content</h2><p>This is mock policy content for testing.</p>",
                    true,
                    null,
                    null,
                    null
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/pages/" + pageUrl;
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<CanvasPage> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    CanvasPage.class
            );

            return response.getBody();
        } catch (Exception e) {
            log.warn("Failed to fetch page from Canvas", e);
            return null;
        }
    }

    /**
     * Fetches the list of published course pages from Canvas so the sync layer
     * can proactively discover contact-oriented pages such as Contacts or Staff
     * even when they are not linked from the course home page.
     *
     * @param courseId The Canvas course ID
     * @return List of course page summaries
     */
    public List<CanvasPageSummary> getCoursePages(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock page index data because the real token is missing.");
            return List.of(
                    new CanvasPageSummary(1L, "course-syllabus", "Course Syllabus", true, null),
                    new CanvasPageSummary(2L, "contacts", "Contacts", true, null)
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/pages?published=true&per_page=100";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasPageSummary>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasPageSummary>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch course pages from Canvas", e);
            return List.of();
        }
    }

    /**
     * Fetches the course front page from Canvas.
     *
     * @param courseId The Canvas course ID
     * @return CanvasPage for the home/front page, or null if unavailable
     */
    public CanvasPage getCourseFrontPage(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock front page data because the real token is missing.");
            return new CanvasPage(
                    1L,
                    "front-page",
                    "Mock Course Home",
                    "<h2>Mock Course Home</h2><p>Instructor: Jane Doe</p><p>Email: jane@example.edu</p>",
                    true,
                    null,
                    null,
                    null
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/front_page";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<CanvasPage> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    CanvasPage.class
            );

            return response.getBody();
        } catch (Exception e) {
            log.warn("Failed to fetch front page from Canvas", e);
            return null;
        }
    }

    /**
     * Fetches the roster of teachers/instructors for a course.
     *
     * @param courseId The Canvas course ID
     * @return List of teacher users
     */
    public List<CanvasTeacher> getCourseTeachers(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock teacher data because the real token is missing.");
            return List.of(new CanvasTeacher(1L, "Jane Doe", "Jane", "Doe, Jane"));
        }

        String url = baseUrl + "/courses/" + courseId + "/users?enrollment_type[]=teacher";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasTeacher>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasTeacher>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch teachers from Canvas", e);
            return List.of();
        }
    }

    /**
     * Fetches all assignments for a specific course from Canvas API.
     *
     * @param courseId The Canvas course ID
     * @return List of CanvasAssignment objects
     */
    public List<CanvasAssignment> getAssignments(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock assignment data because the real token is missing.");
            return List.of(
                    new CanvasAssignment(
                            1L,
                            "Assignment 1: Introduction",
                            "Complete the introductory assignment",
                            "2024-12-31T23:59:59Z",
                            new java.math.BigDecimal("100.00"),
                            "https://canvas.wisc.edu/courses/1001/assignments/1",
                            new String[]{"online_text_entry"},
                            false,
                            null,
                            null
                    ),
                    new CanvasAssignment(
                            2L,
                            "Assignment 2: Project Proposal",
                            "Submit your project proposal",
                            "2025-01-15T23:59:59Z",
                            new java.math.BigDecimal("50.00"),
                            "https://canvas.wisc.edu/courses/1001/assignments/2",
                            new String[]{"online_upload"},
                            false,
                            null,
                            null
                    )
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/assignments?include[]=rubric&include[]=rubric_settings";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasAssignment>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasAssignment>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch assignments from Canvas", e);
            return List.of();
        }
    }

    /**
     * Fetches course tabs so the backend can detect external tools like Piazza
     * during course synchronization.
     *
     * @param courseId The Canvas course ID
     * @return List of course navigation tabs
     */
    public List<CanvasTab> getCourseTabs(Long courseId) {
        String effectiveToken = resolveCanvasToken();
        if (shouldUseMockCanvasData(effectiveToken)) {
            log.debug("Using mock course tab data because the real token is missing.");
            if (Long.valueOf(1001L).equals(courseId)) {
                return List.of(
                        new CanvasTab(
                                "external_tool_piazza",
                                "Piazza",
                                "external",
                                "https://canvas.wisc.edu/courses/1001/external_tools/1",
                                false
                        )
                );
            }
            return List.of();
        }

        String url = baseUrl + "/courses/" + courseId + "/tabs";
        HttpEntity<String> entity = buildAuthenticatedEntity(effectiveToken);

        try {
            ResponseEntity<List<CanvasTab>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasTab>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            log.warn("Failed to fetch course tabs from Canvas", e);
            return List.of();
        }
    }

    private HttpEntity<String> buildAuthenticatedEntity(String effectiveToken) {
        HttpHeaders headers = new HttpHeaders();
        if (effectiveToken != null && !effectiveToken.isBlank()) {
            headers.setBearerAuth(effectiveToken);
        }
        return new HttpEntity<>(headers);
    }

    private boolean shouldUseMockCanvasData(String effectiveToken) {
        return effectiveToken == null
                || effectiveToken.isBlank()
                || MISSING_TOKEN_SENTINEL.equals(effectiveToken);
    }

    private String resolveCanvasToken() {
        String requestToken = resolveCanvasTokenFromRequest();
        if (requestToken != null && !requestToken.isBlank()) {
            return requestToken.trim();
        }
        return token == null ? null : token.trim();
    }

    private String resolveCanvasTokenFromRequest() {
        ServletRequestAttributes attributes =
                (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attributes == null) {
            return null;
        }
        return attributes.getRequest().getHeader(CANVAS_TOKEN_HEADER);
    }
}
