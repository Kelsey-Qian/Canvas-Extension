package com.chatbot.service;

import com.chatbot.model.CanvasAssignment;
import com.chatbot.model.CanvasCourse;
import com.chatbot.model.CanvasModule;
import com.chatbot.model.CanvasModuleItem;
import com.chatbot.model.CanvasPage;
import com.chatbot.model.CanvasPageSummary;
import com.chatbot.model.CanvasSyllabus;
import com.chatbot.model.CanvasTeacher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Service
public class CanvasService {

    private final RestTemplate restTemplate;

    // Pulling the API and Token from application.properties
    @Value("${canvas.api.base-url}")
    private String baseUrl;

    @Value("${canvas.api.token}")
    private String token;

    // Building REST API using spring
    public CanvasService(RestTemplateBuilder restTemplateBuilder) {
        this.restTemplate = restTemplateBuilder.build();
    }

    public List<CanvasCourse> getActiveCourses() {
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock Canvas data because the real token is missing.");
            return List.of(
                    new CanvasCourse(1001L, "Software Engineering", "COMP SCI 506"),
                    new CanvasCourse(1002L, "Introduction to Algorithms", "COMP SCI 577"),
                    new CanvasCourse(1003L, "Artificial Intelligence", "COMP SCI 540")
            );
        }

        System.out.println("Attempting to fetch courses from Canvas API...");

        // Link to user's courses
        String url = baseUrl + "/courses?enrollment_state=active";

        // Setting up authentification header
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            // Sending the GET request to the canvas API
            ResponseEntity<List<CanvasCourse>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasCourse>>() {}
            );

            List<CanvasCourse> courses = response.getBody();

            // Filtering out nulls
            if (courses != null) {
                return courses.stream()
                        .filter(course -> course.name() != null)
                        .collect(Collectors.toList());
            }
        } catch (Exception e) {
            // Error for invalid token
            System.out.println("Failed to fetch from Canvas: " + e.getMessage());
            e.printStackTrace();
        }

        // Returns empty list if user has no classes
        return List.of();
    }

    /**
     * Fetches syllabus information for a specific course from Canvas API.
     * @param courseId The Canvas course ID
     * @return CanvasSyllabus object containing syllabus body
     */
    public CanvasSyllabus getCourseSyllabus(Long courseId) {
        // Mock data for development
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock syllabus data because the real token is missing.");
            return new CanvasSyllabus(
                courseId,
                "Mock Course",
                "MOCK 101",
                "<h2>Course Syllabus</h2><p>This is a mock syllabus for testing purposes.</p>"
            );
        }

        String url = baseUrl + "/courses/" + courseId + "?include[]=syllabus_body";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<CanvasSyllabus> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                CanvasSyllabus.class
            );

            return response.getBody();
        } catch (Exception e) {
            System.out.println("Failed to fetch syllabus from Canvas: " + e.getMessage());
            return null;
        }
    }

    /**
     * Fetches all modules for a specific course from Canvas API.
     * @param courseId The Canvas course ID
     * @return List of CanvasModule objects
     */
    public List<CanvasModule> getCourseModules(Long courseId) {
        // Mock data for development
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock module data because the real token is missing.");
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

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<List<CanvasModule>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<List<CanvasModule>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            System.out.println("Failed to fetch modules from Canvas: " + e.getMessage());
            return List.of();
        }
    }

    /**
     * Fetches all module items for a specific module from Canvas API.
     * @param courseId The Canvas course ID
     * @param moduleId The Canvas module ID
     * @return List of CanvasModuleItem objects
     */
    public List<CanvasModuleItem> getModuleItems(Long courseId, Long moduleId) {
        // Mock data for development
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock module item data because the real token is missing.");
            return List.of();
        }

        String url = baseUrl + "/courses/" + courseId + "/modules/" + moduleId + "/items";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<List<CanvasModuleItem>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<List<CanvasModuleItem>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            System.out.println("Failed to fetch module items from Canvas: " + e.getMessage());
            return List.of();
        }
    }

    /**
     * Fetches a specific page content from Canvas API.
     * @param courseId The Canvas course ID
     * @param pageUrl The page URL identifier
     * @return CanvasPage object containing page content
     */
    public CanvasPage getCoursePage(Long courseId, String pageUrl) {
        // Mock data for development
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock page data because the real token is missing.");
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

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<CanvasPage> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                CanvasPage.class
            );

            return response.getBody();
        } catch (Exception e) {
            System.out.println("Failed to fetch page from Canvas: " + e.getMessage());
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
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock page index data because the real token is missing.");
            return List.of(
                    new CanvasPageSummary(1L, "course-syllabus", "Course Syllabus", true, null),
                    new CanvasPageSummary(2L, "contacts", "Contacts", true, null)
            );
        }

        String url = baseUrl + "/courses/" + courseId + "/pages?published=true&per_page=100";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<List<CanvasPageSummary>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasPageSummary>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            System.out.println("Failed to fetch course pages from Canvas: " + e.getMessage());
            return List.of();
        }
    }

    /**
     * Fetches the course front page from Canvas.
     * @param courseId The Canvas course ID
     * @return CanvasPage for the home/front page, or null if unavailable
     */
    public CanvasPage getCourseFrontPage(Long courseId) {
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock front page data because the real token is missing.");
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

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<CanvasPage> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    CanvasPage.class
            );

            return response.getBody();
        } catch (Exception e) {
            System.out.println("Failed to fetch front page from Canvas: " + e.getMessage());
            return null;
        }
    }

    /**
     * Fetches the roster of teachers/instructors for a course.
     * @param courseId The Canvas course ID
     * @return List of teacher users
     */
    public List<CanvasTeacher> getCourseTeachers(Long courseId) {
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock teacher data because the real token is missing.");
            return List.of(new CanvasTeacher(1L, "Jane Doe", "Jane", "Doe, Jane"));
        }

        String url = baseUrl + "/courses/" + courseId + "/users?enrollment_type[]=teacher";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<List<CanvasTeacher>> response = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    entity,
                    new ParameterizedTypeReference<List<CanvasTeacher>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            System.out.println("Failed to fetch teachers from Canvas: " + e.getMessage());
            return List.of();
        }
    }

    /**
     * Fetches all assignments for a specific course from Canvas API.
     * @param courseId The Canvas course ID
     * @return List of CanvasAssignment objects
     */
    public List<CanvasAssignment> getAssignments(Long courseId) {
        // Mock data for development
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock assignment data because the real token is missing.");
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

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        HttpEntity<String> entity = new HttpEntity<>(headers);

        try {
            ResponseEntity<List<CanvasAssignment>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<List<CanvasAssignment>>() {}
            );

            return response.getBody() != null ? response.getBody() : List.of();
        } catch (Exception e) {
            System.out.println("Failed to fetch assignments from Canvas: " + e.getMessage());
            e.printStackTrace();
            return List.of();
        }
    }
}
