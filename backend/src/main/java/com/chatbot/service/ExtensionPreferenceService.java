package com.chatbot.service;

import com.chatbot.dto.ExtensionPreferenceRequest;
import com.chatbot.dto.ExtensionPreferenceResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ExtensionPreference;
import com.chatbot.repository.ExtensionPreferenceRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles retrieval and updates of per-user extension preferences.
 */
@Service
public class ExtensionPreferenceService {

    private final ExtensionPreferenceRepository extensionPreferenceRepository;
    private final CurrentUserService currentUserService;

    public ExtensionPreferenceService(
            ExtensionPreferenceRepository extensionPreferenceRepository,
            CurrentUserService currentUserService
    ) {
        this.extensionPreferenceRepository = extensionPreferenceRepository;
        this.currentUserService = currentUserService;
    }

    /**
     * Returns preferences for the current user, creating defaults when none exist.
     *
     * @return current user's preference response
     */
    @Transactional
    public ExtensionPreferenceResponse getPreferences() {
        AppUser user = currentUserService.getDefaultUser();
        ExtensionPreference preference = extensionPreferenceRepository.findByUser(user)
                .orElseGet(() -> {
                    ExtensionPreference defaults = new ExtensionPreference();
                    defaults.setUser(user);
                    return extensionPreferenceRepository.save(defaults);
                });
        return toResponse(preference);
    }

    /**
     * Updates all preference fields for the current user and returns the updated response.
     *
     * @param request updated preference values
     * @return updated preference response
     */
    @Transactional
    public ExtensionPreferenceResponse updatePreferences(ExtensionPreferenceRequest request) {
        AppUser user = currentUserService.getDefaultUser();
        ExtensionPreference preference = extensionPreferenceRepository.findByUser(user)
                .orElseGet(() -> {
                    ExtensionPreference defaults = new ExtensionPreference();
                    defaults.setUser(user);
                    return defaults;
                });
        preference.setTheme(request.theme());
        preference.setSidebarCollapsed(request.sidebarCollapsed());
        preference.setChatExpanded(request.chatExpanded());
        preference.setRemindersEnabled(request.remindersEnabled());
        preference.setPopupRemindersEnabled(request.popupRemindersEnabled());
        return toResponse(extensionPreferenceRepository.save(preference));
    }

    /**
     * Converts a preference entity into the API response shape.
     */
    public ExtensionPreferenceResponse toResponse(ExtensionPreference preference) {
        return new ExtensionPreferenceResponse(
                preference.getId(),
                preference.getTheme(),
                preference.isSidebarCollapsed(),
                preference.isChatExpanded(),
                preference.isRemindersEnabled(),
                preference.isPopupRemindersEnabled()
        );
    }
}
