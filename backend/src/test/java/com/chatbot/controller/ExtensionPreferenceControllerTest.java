package com.chatbot.controller;

import com.chatbot.dto.ExtensionPreferenceResponse;
import com.chatbot.service.ExtensionPreferenceService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for ExtensionPreferenceController using MockMvc.
 */
@WebMvcTest(ExtensionPreferenceController.class)
class ExtensionPreferenceControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ExtensionPreferenceService extensionPreferenceService;

    /**
     * Checks that GET /api/preferences returns 200 with all serialized preference fields.
     */
    @Test
    void getPreferencesReturns200WithAllFields() throws Exception {
        when(extensionPreferenceService.getPreferences()).thenReturn(
                new ExtensionPreferenceResponse(10L, "dark", true, false, true, false)
        );

        mockMvc.perform(get("/api/preferences"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.theme").value("dark"))
                .andExpect(jsonPath("$.sidebarCollapsed").value(true))
                .andExpect(jsonPath("$.chatExpanded").value(false))
                .andExpect(jsonPath("$.remindersEnabled").value(true))
                .andExpect(jsonPath("$.popupRemindersEnabled").value(false));
    }

    /**
     * Checks that PATCH /api/preferences returns 200 with updated preference fields.
     */
    @Test
    void updatePreferencesReturns200WithUpdatedFields() throws Exception {
        when(extensionPreferenceService.updatePreferences(any())).thenReturn(
                new ExtensionPreferenceResponse(10L, "light", false, true, false, true)
        );

        mockMvc.perform(patch("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "theme": "light",
                                  "sidebarCollapsed": false,
                                  "chatExpanded": true,
                                  "remindersEnabled": false,
                                  "popupRemindersEnabled": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.theme").value("light"))
                .andExpect(jsonPath("$.sidebarCollapsed").value(false))
                .andExpect(jsonPath("$.chatExpanded").value(true))
                .andExpect(jsonPath("$.remindersEnabled").value(false))
                .andExpect(jsonPath("$.popupRemindersEnabled").value(true));
    }
}
