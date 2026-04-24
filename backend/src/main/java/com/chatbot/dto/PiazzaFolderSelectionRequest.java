package com.chatbot.dto;

import java.util.List;

/**
 * Request payload used to choose the best Piazza folder for a generated draft.
 */
public record PiazzaFolderSelectionRequest(
        String courseName,
        String draftTitle,
        String draftBody,
        List<String> folderOptions
) {
}
