package com.chatbot.controller;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.service.ReminderService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes reminder data that is ready to be shown in the client.
 */
@RestController
@RequestMapping("/api/reminders")
@CrossOrigin(origins = "*")
public class ReminderController {

    private final ReminderService reminderService;

    public ReminderController(ReminderService reminderService) {
        this.reminderService = reminderService;
    }

    /**
     * Returns due popup reminders for the current user.
     *
     * @return active in-app reminder payloads
     */
    @GetMapping("/active")
    public List<ReminderResponse> getActivePopupReminders() {
        return reminderService.getActivePopupReminders();
    }
}
