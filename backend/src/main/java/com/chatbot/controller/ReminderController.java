package com.chatbot.controller;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.dto.ReminderRuleResponse;
import com.chatbot.dto.ReminderRuleUpdateRequest;
import com.chatbot.service.ReminderRuleService;
import com.chatbot.service.ReminderService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes reminder endpoints consumed by the Chrome extension content script.
 *
 * <p>The extension polls {@code GET /api/reminders/active} on page load and at
 * a regular interval to determine whether a reminder banner should be shown on
 * the current Canvas page. When the student dismisses a banner the extension
 * calls {@code PATCH /api/reminders/{deliveryId}/dismiss} to record the action
 * in the backend so the same reminder is not shown again.
 *
 * <p>All endpoints use {@code @CrossOrigin(origins = "*")} so the extension
 * content script, which runs in the Canvas page origin, is permitted to call
 * the locally hosted backend during development and demo sessions.
 */
@RestController
@RequestMapping("/api/reminders")
@CrossOrigin(origins = "*")
public class ReminderController {

    private final ReminderService reminderService;
    private final ReminderRuleService reminderRuleService;

    /**
     * Constructs the controller with its service dependencies.
     *
     * @param reminderService     service that contains reminder delivery business logic
     * @param reminderRuleService service that manages reminder rule retrieval and updates
     */
    public ReminderController(ReminderService reminderService, ReminderRuleService reminderRuleService) {
        this.reminderService = reminderService;
        this.reminderRuleService = reminderRuleService;
    }

    /**
     * Returns popup reminders that are currently due for the active user.
     *
     * <p>The service generates any missing delivery entries before reading the
     * active list, so reminders for recently created to-do items are included
     * in the response without delay. The extension displays the highest-priority
     * reminder from this list as a floating in-page banner.
     *
     * <p>HTTP responses:
     * <ul>
     *   <li>{@code 200 OK} — zero or more active reminder payloads</li>
     * </ul>
     *
     * @return active in-app popup reminder payloads ordered by scheduled time
     */
    @GetMapping("/active")
    public List<ReminderResponse> getActivePopupReminders(
            @RequestHeader(value = "X-Canvas-Token", required = false) String canvasToken
    ) {
        return reminderService.getActivePopupReminders(canvasToken);
    }

    /**
     * Marks one popup reminder as dismissed so it is no longer returned by the
     * active endpoint and the extension removes the banner from the page.
     *
     * <p>The service validates that the delivery belongs to the current user,
     * is a popup reminder, and has not already been handled before recording
     * the dismissal. The extension calls this endpoint when the student clicks
     * the Dismiss button on the in-page reminder banner.
     *
     * <p>HTTP responses:
     * <ul>
     *   <li>{@code 200 OK} — updated reminder payload with status {@code dismissed}</li>
     *   <li>{@code 400 Bad Request} — the delivery does not exist, belongs to a
     *       different user, is not a popup reminder, or was already dismissed</li>
     * </ul>
     *
     * @param deliveryId identifier of the reminder delivery entry to dismiss
     * @return the updated reminder response after the dismissal is recorded
     */
    @PatchMapping("/{deliveryId}/dismiss")
    public ReminderResponse dismissPopupReminder(@PathVariable Long deliveryId) {
        return reminderService.dismissPopupReminder(deliveryId);
    }

    /**
     * Returns the current user's in-app popup reminder rule.
     *
     * <p>When no rule exists yet a default 30-minute rule is created
     * automatically so the extension popup always has a value to display.
     *
     * <p>HTTP responses:
     * <ul>
     *   <li>{@code 200 OK} — the current popup reminder rule</li>
     * </ul>
     *
     * @return the popup reminder rule for the current user
     */
    @GetMapping("/rules")
    public ReminderRuleResponse getPopupRule() {
        return reminderRuleService.getPopupRule();
    }

    /**
     * Updates the notification interval or enabled state of a popup reminder rule.
     *
     * <p>Only fields present in the request body are applied. Omitting a field
     * leaves its current value unchanged.
     *
     * <p>HTTP responses:
     * <ul>
     *   <li>{@code 200 OK} — the updated reminder rule</li>
     *   <li>{@code 400 Bad Request} — the rule does not exist or belongs to a different user</li>
     * </ul>
     *
     * @param id      identifier of the rule to update
     * @param request fields to update; {@code null} fields are ignored
     * @return the updated reminder rule
     */
    @PatchMapping("/rules/{id}")
    public ReminderRuleResponse updatePopupRule(
            @PathVariable Long id,
            @RequestBody ReminderRuleUpdateRequest request
    ) {
        return reminderRuleService.updatePopupRule(id, request.offsetMinutes(), request.enabled());
    }
}
