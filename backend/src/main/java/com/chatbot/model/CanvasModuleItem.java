package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas API response model for module items.
 * Maps to Canvas API /courses/:id/modules/:module_id/items endpoint.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasModuleItem(
    Long id,

    @JsonProperty("module_id")
    Long moduleId,

    Integer position,
    String title,
    Integer indent,
    String type,

    @JsonProperty("content_id")
    Long contentId,

    @JsonProperty("html_url")
    String htmlUrl,

    String url,

    @JsonProperty("page_url")
    String pageUrl,

    @JsonProperty("external_url")
    String externalUrl,

    @JsonProperty("new_tab")
    Boolean newTab,

    @JsonProperty("completion_requirement")
    CompletionRequirement completionRequirement
) {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CompletionRequirement(
        String type,

        @JsonProperty("min_score")
        Double minScore,

        Boolean completed
    ) {}
}
