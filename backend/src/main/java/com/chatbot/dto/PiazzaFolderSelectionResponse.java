package com.chatbot.dto;

/**
 * Structured LLM response describing the recommended Piazza folder.
 *
 * @param selectedIndex one-based folder index from the provided option list
 * @param reason short explanation of the choice
 * @param usedFallback whether the model used a generic fallback folder
 */
public record PiazzaFolderSelectionResponse(
        Integer selectedIndex,
        String reason,
        Boolean usedFallback
) {
}
