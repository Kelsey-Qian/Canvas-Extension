package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for course teacher roster entries.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasTeacher(
        Long id,
        String name,

        @JsonProperty("short_name")
        String shortName,

        @JsonProperty("sortable_name")
        String sortableName
) {
}
