package com.chatbot.dto;

/**
 * Response payload for a reminder rule returned to the client.
 *
 * @param id            identifier of this reminder rule
 * @param channel       delivery channel, e.g. {@code in_app_popup}
 * @param offsetMinutes minutes before the due date when the reminder fires
 * @param enabled       whether the rule is active
 */
public record ReminderRuleResponse(
        Long id,
        String channel,
        int offsetMinutes,
        boolean enabled
) {
}
