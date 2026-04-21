package com.chatbot.controller;

import com.chatbot.dto.ExtensionPreferenceRequest;
import com.chatbot.dto.ExtensionPreferenceResponse;
import com.chatbot.service.ExtensionPreferenceService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Exposes endpoints for reading and updating per-user extension preferences.
 */
@RestController
@RequestMapping("/api/preferences")
@CrossOrigin(origins = "*")
public class ExtensionPreferenceController {

    private final ExtensionPreferenceService extensionPreferenceService;

    public ExtensionPreferenceController(ExtensionPreferenceService extensionPreferenceService) {
        this.extensionPreferenceService = extensionPreferenceService;
    }

    /**
     * Returns preferences for the current user.
     *
     * @return preference response
     */
    @GetMapping
    public ExtensionPreferenceResponse getPreferences() {
        return extensionPreferenceService.getPreferences();
    }

    /**
     * Updates all preference fields for the current user.
     *
     * @param request updated preference values
     * @return updated preference response
     */
    @PatchMapping
    public ExtensionPreferenceResponse updatePreferences(@RequestBody ExtensionPreferenceRequest request) {
        return extensionPreferenceService.updatePreferences(request);
    }
}
