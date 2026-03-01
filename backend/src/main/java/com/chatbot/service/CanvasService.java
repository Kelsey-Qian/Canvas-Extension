package com.chatbot.service;

import com.chatbot.model.CanvasCourse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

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
        // DELETE ONCE TOKEN IS SETUP -  hardcoded for sprint 1 deliverable since we don't have our token
        if ("ASKTAFORTOKEN".equals(token)) {
            System.out.println("Using mock Canvas data because the real token is missing.");
            return List.of(
                    new CanvasCourse(1001L, "Software Engineering", "COMP SCI 506"),
                    new CanvasCourse(1002L, "Introduction to Algorithms", "COMP SCI 577"),
                    new CanvasCourse(1003L, "Artificial Intelligence", "COMP SCI 540")
            );
        }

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
        }

        // Returns empty list if user has no classes
        return List.of();
    }
}