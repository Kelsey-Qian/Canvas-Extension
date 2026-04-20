package com.chatbot.dto;

/**
 * Request payload used to update a user's extension preferences.
 */
public record ExtensionPreferenceRequest(
        String theme,
        boolean sidebarCollapsed,
        boolean chatExpanded,
        boolean remindersEnabled,
        boolean popupRemindersEnabled
) {
}
