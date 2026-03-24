package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for course syllabus information.
 * Maps to Canvas API /courses/:id endpoint with include[]=syllabus_body.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasSyllabus(
    Long id,
    String name,

    @JsonProperty("course_code")
    String courseCode,

    @JsonProperty("syllabus_body")
    String syllabusBody
) {}
