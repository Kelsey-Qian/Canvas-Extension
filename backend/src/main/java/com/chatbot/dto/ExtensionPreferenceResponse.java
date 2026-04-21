package com.chatbot.dto;

/**
 * Response payload describing a user's extension preferences.
 */
public record ExtensionPreferenceResponse(
        Long id,
        String theme,
        boolean sidebarCollapsed,
        boolean chatExpanded,
        boolean remindersEnabled,
        boolean popupRemindersEnabled
) {
}
