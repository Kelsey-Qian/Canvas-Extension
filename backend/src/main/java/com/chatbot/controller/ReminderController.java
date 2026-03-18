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
 * Exposes reminder endpoints used by the extension client.
 *
 * This controller returns popup reminders that should be shown now
 * and lets the client dismiss one popup reminder after the user handles it.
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
     * Returns popup reminders that are already due for the current user.
     *
     * @return active in-app reminder payloads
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
