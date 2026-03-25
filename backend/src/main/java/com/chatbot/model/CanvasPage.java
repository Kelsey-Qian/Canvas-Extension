package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for course pages.
 * Maps to Canvas API /courses/:id/pages/:url endpoint.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasPage(
    @JsonProperty("page_id")
    Long pageId,

    String url,
    String title,
    String body,
    Boolean published,

    @JsonProperty("created_at")
    String createdAt,

    @JsonProperty("updated_at")
    String updatedAt,

    @JsonProperty("html_url")
    String htmlUrl
) {}
