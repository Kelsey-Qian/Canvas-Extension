package com.chatbot.service;

import com.chatbot.entity.Course;
import com.chatbot.entity.CourseDocument;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;

/**
 * Calls the llm-service structured extraction endpoint during policy sync so
 * contact metadata can be derived once and stored in the database.
 */
@Service
public class CourseContactLlmExtractionService {

    private final RestTemplate restTemplate;
    private final String llmServiceUrl;

    public CourseContactLlmExtractionService(
            RestTemplateBuilder restTemplateBuilder,
            @Value("${llm.service.url:http://localhost:8001}") String llmServiceUrl
    ) {
        this.restTemplate = restTemplateBuilder.build();
        this.llmServiceUrl = llmServiceUrl;
    }

    public CourseContactExtractionResult extract(Course course, List<CourseDocument> documents) {
        if (documents == null || documents.isEmpty()) {
            return emptyResult();
        }

        List<DocumentPayload> payloadDocuments = documents.stream()
                .filter(document -> document.getContentText() != null && !document.getContentText().isBlank())
                .map(document -> new DocumentPayload(
                        document.getSourceType(),
                        document.getTitle(),
                        document.getContentText(),
                        document.getSourceUrl()
                ))
                .toList();

        if (payloadDocuments.isEmpty()) {
            return emptyResult();
        }

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);

            ExtractionRequest request = new ExtractionRequest(
                    course.getCanvasCourseId(),
                    course.getCourseName(),
                    payloadDocuments
            );

            HttpEntity<ExtractionRequest> entity = new HttpEntity<>(request, headers);
            ExtractionResponse response = restTemplate.postForObject(
                    llmServiceUrl + "/extract/course-contact",
                    entity,
                    ExtractionResponse.class
            );

            if (response == null) {
                return emptyResult();
            }

            return new CourseContactExtractionResult(
                    normalizeContacts(response.instructors()),
                    normalizeContacts(response.tas()),
                    normalize(response.preferredContactMethod()),
                    normalize(response.preferredContactNotes())
            );
        } catch (Exception exception) {
            return emptyResult();
        }
    }

    private CourseContactExtractionResult emptyResult() {
        return new CourseContactExtractionResult(List.of(), List.of(), null, null);
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private List<CourseContactPerson> normalizeContacts(List<ContactPayload> contacts) {
        if (contacts == null || contacts.isEmpty()) {
            return List.of();
        }

        List<CourseContactPerson> normalized = new ArrayList<>();
        for (ContactPayload contact : contacts) {
            if (contact == null) {
                continue;
            }
            String name = normalize(contact.name());
            String email = normalize(contact.email());
            if (name == null && email == null) {
                continue;
            }
            normalized.add(new CourseContactPerson(name, email));
        }
        return normalized;
    }

    private record DocumentPayload(
            String sourceType,
            String title,
            String contentText,
            String sourceUrl
    ) {
    }

    private record ExtractionRequest(
            Long canvasCourseId,
            String courseName,
            List<DocumentPayload> documents
    ) {
    }

    private record ExtractionResponse(
            List<ContactPayload> instructors,
            List<ContactPayload> tas,
            String preferredContactMethod,
            String preferredContactNotes
    ) {
    }

    private record ContactPayload(
            String name,
            String email
    ) {
    }
}
