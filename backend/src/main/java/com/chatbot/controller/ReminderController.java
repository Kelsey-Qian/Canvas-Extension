package com.chatbot.controller;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.service.ReminderService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * This controller exposes reminder endpoints for the browser extension.
 *
 * The controller does not build reminder data by itself.
 * It receives an HTTP request, calls {@link ReminderService},
 * and returns the result to the client.
 *
 * In this file, there are two main jobs:
 * return popup reminders that should show now,
 * and mark one popup reminder as handled when the user dismisses it.
 */
@RestController
@RequestMapping("/api/reminders")
@CrossOrigin(origins = "*")
public class ReminderController {

    private final ReminderService reminderService;

    /**
     * Saves the service dependency used by every reminder endpoint in this controller.
     *
     * @param reminderService service that contains the reminder business logic.
     */
    public ReminderController(ReminderService reminderService) {
        this.reminderService = reminderService;
    }

    /**
     * Returns popup reminders whose reminder time has already passed.
     *
     * This endpoint is used when the extension wants to know
     * which reminder popups should be visible right now.
     *
     * The controller forwards the request to the service layer
     * and returns the list it gets back.
     *
     * @return popup reminders that should show now.
     */
    @GetMapping("/active")
    public List<ReminderResponse> getActivePopupReminders() {
        // Ask the service for popup reminders that should already be visible now.
        return reminderService.getActivePopupReminders();
    }

    /**
     * Hides one popup reminder by marking it as handled for the current user.
     *
     * This endpoint is used after the user closes or dismisses a popup reminder.
     * The delivery id tells the backend which reminder entry should be updated.
     *
     * If the reminder exists and still belongs to the current user,
     * the service marks it as handled and returns the updated reminder data.
     *
     * @param deliveryId reminder entry to hide.
     * @return the updated reminder after it is handled.
     */
    @PatchMapping("/{deliveryId}/dismiss")
    public ReminderResponse dismissPopupReminder(@PathVariable Long deliveryId) {
        // Forward the dismiss request to the service and return the updated reminder.
        return reminderService.dismissPopupReminder(deliveryId);
    }
}
