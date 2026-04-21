package com.chatbot.service;

import com.chatbot.dto.ExtensionPreferenceRequest;
import com.chatbot.dto.ExtensionPreferenceResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ExtensionPreference;
import com.chatbot.repository.ExtensionPreferenceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for ExtensionPreferenceService.
 */
@ExtendWith(MockitoExtension.class)
class ExtensionPreferenceServiceTest {

    @Mock
    private ExtensionPreferenceRepository extensionPreferenceRepository;

    @Mock
    private CurrentUserService currentUserService;

    private ExtensionPreferenceService extensionPreferenceService;

    @BeforeEach
    void setUp() {
        extensionPreferenceService = new ExtensionPreferenceService(
                extensionPreferenceRepository,
                currentUserService
        );
    }

    /**
     * Checks that getPreferences returns the existing record when one is found.
     */
    @Test
    void getPreferencesReturnsExistingPreferences() {
        AppUser user = buildUser(1L);
        ExtensionPreference preference = buildPreference(10L, user, "dark", true, false, true, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(extensionPreferenceRepository.findByUser(user)).thenReturn(Optional.of(preference));

        ExtensionPreferenceResponse response = extensionPreferenceService.getPreferences();

        assertEquals(10L, response.id());
        assertEquals("dark", response.theme());
        assertTrue(response.sidebarCollapsed());
        assertFalse(response.chatExpanded());
        assertTrue(response.remindersEnabled());
        assertFalse(response.popupRemindersEnabled());
        verify(extensionPreferenceRepository, never()).save(any());
    }

    /**
     * Checks that getPreferences auto-creates and saves defaults when none exist.
     */
    @Test
    void getPreferencesAutoCreatesDefaultsWhenNoneExist() {
        AppUser user = buildUser(2L);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(extensionPreferenceRepository.findByUser(user)).thenReturn(Optional.empty());
        when(extensionPreferenceRepository.save(any(ExtensionPreference.class)))
                .thenAnswer(invocation -> {
                    ExtensionPreference saved = invocation.getArgument(0);
                    ReflectionTestUtils.setField(saved, "id", 20L);
                    return saved;
                });

        ExtensionPreferenceResponse response = extensionPreferenceService.getPreferences();

        ArgumentCaptor<ExtensionPreference> captor = ArgumentCaptor.forClass(ExtensionPreference.class);
        verify(extensionPreferenceRepository).save(captor.capture());

        ExtensionPreference saved = captor.getValue();
        assertEquals(user, saved.getUser());
        assertEquals("light", saved.getTheme());
        assertFalse(saved.isSidebarCollapsed());
        assertTrue(saved.isChatExpanded());
        assertTrue(saved.isRemindersEnabled());
        assertTrue(saved.isPopupRemindersEnabled());

        assertEquals(20L, response.id());
        assertEquals("light", response.theme());
    }

    /**
     * Checks that updatePreferences updates all fields and returns the updated response.
     */
    @Test
    void updatePreferencesUpdatesAllFieldsAndReturnsResponse() {
        AppUser user = buildUser(3L);
        ExtensionPreference existing = buildPreference(30L, user, "light", false, true, true, true);
        ExtensionPreferenceRequest request = new ExtensionPreferenceRequest("dark", true, false, false, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(extensionPreferenceRepository.findByUser(user)).thenReturn(Optional.of(existing));
        when(extensionPreferenceRepository.save(any(ExtensionPreference.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ExtensionPreferenceResponse response = extensionPreferenceService.updatePreferences(request);

        ArgumentCaptor<ExtensionPreference> captor = ArgumentCaptor.forClass(ExtensionPreference.class);
        verify(extensionPreferenceRepository).save(captor.capture());

        ExtensionPreference saved = captor.getValue();
        assertEquals("dark", saved.getTheme());
        assertTrue(saved.isSidebarCollapsed());
        assertFalse(saved.isChatExpanded());
        assertFalse(saved.isRemindersEnabled());
        assertFalse(saved.isPopupRemindersEnabled());

        assertEquals(30L, response.id());
        assertEquals("dark", response.theme());
        assertTrue(response.sidebarCollapsed());
        assertFalse(response.chatExpanded());
        assertFalse(response.remindersEnabled());
        assertFalse(response.popupRemindersEnabled());
    }

    /**
     * Checks that toResponse correctly maps all fields from the entity.
     */
    @Test
    void toResponseCorrectlyMapsAllFields() {
        AppUser user = buildUser(4L);
        ExtensionPreference preference = buildPreference(40L, user, "dark", true, true, false, true);

        ExtensionPreferenceResponse response = extensionPreferenceService.toResponse(preference);

        assertEquals(40L, response.id());
        assertEquals("dark", response.theme());
        assertTrue(response.sidebarCollapsed());
        assertTrue(response.chatExpanded());
        assertFalse(response.remindersEnabled());
        assertTrue(response.popupRemindersEnabled());
    }

    private AppUser buildUser(Long id) {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        user.setCanvasId(id + 1000);
        user.setFullName("Test User");
        user.setEmail("user" + id + "@example.com");
        return user;
    }

    private ExtensionPreference buildPreference(
            Long id,
            AppUser user,
            String theme,
            boolean sidebarCollapsed,
            boolean chatExpanded,
            boolean remindersEnabled,
            boolean popupRemindersEnabled
    ) {
        ExtensionPreference preference = new ExtensionPreference();
        ReflectionTestUtils.setField(preference, "id", id);
        preference.setUser(user);
        preference.setTheme(theme);
        preference.setSidebarCollapsed(sidebarCollapsed);
        preference.setChatExpanded(chatExpanded);
        preference.setRemindersEnabled(remindersEnabled);
        preference.setPopupRemindersEnabled(popupRemindersEnabled);
        return preference;
    }
}
