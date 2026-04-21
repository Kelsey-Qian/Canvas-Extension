package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasAssignment(
    Long id,
    String name,
    String description,

    @JsonProperty("due_at")
    String dueAt,

    @JsonProperty("points_possible")
    BigDecimal pointsPossible,

    @JsonProperty("html_url")
    String htmlUrl,

    @JsonProperty("submission_types")
    String[] submissionTypes,

    @JsonProperty("has_submitted_submissions")
    Boolean hasSubmittedSubmissions,

    Object rubric,

    @JsonProperty("rubric_settings")
    Object rubricSettings
) {}
