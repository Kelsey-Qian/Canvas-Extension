package com.chatbot.controller;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.service.ReminderService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Tests the reminder controller endpoint that returns popup reminders to show now.
 */
@WebMvcTest(ReminderController.class)
class ReminderControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ReminderService reminderService;

    /**
     * Makes sure the active reminder endpoint returns the reminder fields the extension needs.
     */
    @Test
    void getActivePopupRemindersReturnsSerializedResponse() throws Exception {
        when(reminderService.getActivePopupReminders()).thenReturn(List.of(
                new ReminderResponse(
                        91L,
                        "in_app_popup",
                        "2026-03-16T16:30",
                        41L,
                        "Study for quiz",
                        "2026-03-16T17:00",
                        "CS 506",
                        "pending"
                )
        ));

        mockMvc.perform(get("/api/reminders/active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].deliveryId").value(91))
                .andExpect(jsonPath("$[0].channel").value("in_app_popup"))
                .andExpect(jsonPath("$[0].scheduledFor").value("2026-03-16T16:30"))
                .andExpect(jsonPath("$[0].todoId").value(41))
                .andExpect(jsonPath("$[0].todoTitle").value("Study for quiz"))
                .andExpect(jsonPath("$[0].dueAt").value("2026-03-16T17:00"))
                .andExpect(jsonPath("$[0].courseName").value("CS 506"))
                .andExpect(jsonPath("$[0].status").value("pending"));
    }

    /**
     * Makes sure the dismiss endpoint returns the updated reminder fields.
     */
    @Test
    void dismissPopupReminderReturnsSerializedResponse() throws Exception {
        when(reminderService.dismissPopupReminder(91L)).thenReturn(
                new ReminderResponse(
                        91L,
                        "in_app_popup",
                        "2026-03-16T16:30",
                        41L,
                        "Study for quiz",
                        "2026-03-16T17:00",
                        "CS 506",
                        "dismissed"
                )
        );

        mockMvc.perform(patch("/api/reminders/91/dismiss"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryId").value(91))
                .andExpect(jsonPath("$.channel").value("in_app_popup"))
                .andExpect(jsonPath("$.scheduledFor").value("2026-03-16T16:30"))
                .andExpect(jsonPath("$.todoId").value(41))
                .andExpect(jsonPath("$.todoTitle").value("Study for quiz"))
                .andExpect(jsonPath("$.dueAt").value("2026-03-16T17:00"))
                .andExpect(jsonPath("$.courseName").value("CS 506"))
                .andExpect(jsonPath("$.status").value("dismissed"));
    }

    /**
     * Makes sure the dismiss endpoint returns a bad request when the reminder cannot be handled.
     */
    @Test
    void dismissPopupReminderReturnsBadRequestWhenReminderIsMissing() throws Exception {
        when(reminderService.dismissPopupReminder(99L))
                .thenThrow(new IllegalArgumentException("Active popup reminder not found"));

        mockMvc.perform(patch("/api/reminders/99/dismiss"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value("error"))
                .andExpect(jsonPath("$.message").value("Active popup reminder not found"));
    }
}
