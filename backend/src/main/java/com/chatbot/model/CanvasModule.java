package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * Canvas API response model for course modules.
 * Maps to Canvas API /courses/:id/modules endpoint.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasModule(
    Long id,
    String name,

    @JsonProperty("unlock_at")
    String unlockAt,

    @JsonProperty("require_sequential_progress")
    Boolean requireSequentialProgress,

    @JsonProperty("publish_final_grade")
    Boolean publishFinalGrade,

    @JsonProperty("prerequisite_module_ids")
    List<Long> prerequisiteModuleIds,

    Integer position,

    @JsonProperty("items_count")
    Integer itemsCount,

    @JsonProperty("items_url")
    String itemsUrl,

    List<CanvasModuleItem> items
) {}
