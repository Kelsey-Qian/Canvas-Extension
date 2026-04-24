package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for course navigation tabs.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasTab(
        String id,
        String label,
        String type,

        @JsonProperty("html_url")
        String htmlUrl,

        Boolean hidden
) {
}
