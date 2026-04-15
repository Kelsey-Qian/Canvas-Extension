package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for one entry in the user's todo feed.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasTodoItem(
        Long id,
        String type,

        @JsonProperty("course_id")
        Long courseId,

        @JsonProperty("context_name")
        String contextName,

        CanvasAssignment assignment
) {
    /**
     * Nested assignment payload included in Canvas todo entries.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CanvasAssignment(
            Long id,
            String name,
            String description,

            @JsonProperty("course_id")
            Long courseId,

            @JsonProperty("due_at")
            String dueAt,

            @JsonProperty("html_url")
            String htmlUrl
    ) {
    }
}
