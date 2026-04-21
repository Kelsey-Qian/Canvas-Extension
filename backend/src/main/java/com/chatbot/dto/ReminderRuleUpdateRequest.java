package com.chatbot.dto;

/**
 * Request payload for updating a reminder rule.
 *
 * <p>Both fields are optional. Only non-null values are applied to the rule so
 * the caller can update a single field without supplying the other.
 *
 * @param offsetMinutes minutes before the due date when the reminder fires,
 *                      or {@code null} to leave the current value unchanged
 * @param enabled       whether the rule should be active,
 *                      or {@code null} to leave the current value unchanged
 */
public record ReminderRuleUpdateRequest(
        Integer offsetMinutes,
        Boolean enabled
) {
}
