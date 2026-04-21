package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Minimal Canvas course page metadata used when scanning the course page index
 * for relevant policy/contact pages to sync.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasPageSummary(
        @JsonProperty("page_id")
        Long pageId,

        String url,
        String title,
        Boolean published,

        @JsonProperty("html_url")
        String htmlUrl
) {
}
