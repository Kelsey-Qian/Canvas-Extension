package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canvas profile payload for the current authenticated user.
 */
public record CanvasCurrentUserProfile(
        Long id,
        String name,
        @JsonProperty("short_name") String shortName,
        @JsonProperty("sortable_name") String sortableName,
        @JsonProperty("primary_email") String primaryEmail,
        @JsonProperty("login_id") String loginId
) {
}
