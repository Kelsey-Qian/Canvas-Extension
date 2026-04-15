package com.chatbot.service;

import com.chatbot.dto.ReminderRuleResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ReminderRule;
import com.chatbot.repository.ReminderRuleRepository;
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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Tests the reminder rule service: default rule seeding, rule retrieval,
 * and rule updates.
 */
@ExtendWith(MockitoExtension.class)
class ReminderRuleServiceTest {

    @Mock
    private ReminderRuleRepository reminderRuleRepository;

    @Mock
    private CurrentUserService currentUserService;

    private ReminderRuleService reminderRuleService;

    @BeforeEach
    void setUp() {
        reminderRuleService = new ReminderRuleService(reminderRuleRepository, currentUserService);
    }

    /**
     * Checks that an existing rule is returned without creating a new one.
     */
    @Test
    void getPopupRuleReturnsExistingRule() {
        AppUser user = buildUser(11L);
        ReminderRule rule = buildRule(51L, user, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findByUserIdAndChannel(11L, "in_app_popup"))
                .thenReturn(Optional.of(rule));

        ReminderRuleResponse response = reminderRuleService.getPopupRule();

        assertEquals(51L, response.id());
        assertEquals("in_app_popup", response.channel());
        assertEquals(30, response.offsetMinutes());
        assertTrue(response.enabled());
        verify(reminderRuleRepository, never()).save(any(ReminderRule.class));
    }

    /**
     * Checks that a default 30-minute rule is created when none exists yet.
     */
    @Test
    void getPopupRuleSeedsDefaultWhenMissing() {
        AppUser user = buildUser(12L);
        ReminderRule savedRule = buildRule(52L, user, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findByUserIdAndChannel(12L, "in_app_popup"))
                .thenReturn(Optional.empty());
        when(reminderRuleRepository.save(any(ReminderRule.class))).thenReturn(savedRule);

        ReminderRuleResponse response = reminderRuleService.getPopupRule();

        ArgumentCaptor<ReminderRule> ruleCaptor = ArgumentCaptor.forClass(ReminderRule.class);
        verify(reminderRuleRepository).save(ruleCaptor.capture());

        ReminderRule created = ruleCaptor.getValue();
        assertEquals("in_app_popup", created.getChannel());
        assertEquals(30, created.getOffsetMinutes());
        assertTrue(created.isEnabled());
        assertEquals(52L, response.id());
    }

    /**
     * Checks that the offset is updated when a valid rule id and new offset are given.
     */
    @Test
    void updatePopupRuleChangesOffset() {
        AppUser user = buildUser(13L);
        ReminderRule rule = buildRule(53L, user, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findById(53L)).thenReturn(Optional.of(rule));
        when(reminderRuleRepository.save(any(ReminderRule.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ReminderRuleResponse response = reminderRuleService.updatePopupRule(53L, 60, null);

        assertEquals(60, response.offsetMinutes());
        assertTrue(response.enabled());
    }

    /**
     * Checks that the enabled flag is set to false when disabled through the update.
     */
    @Test
    void updatePopupRuleDisablesRule() {
        AppUser user = buildUser(14L);
        ReminderRule rule = buildRule(54L, user, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findById(54L)).thenReturn(Optional.of(rule));
        when(reminderRuleRepository.save(any(ReminderRule.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ReminderRuleResponse response = reminderRuleService.updatePopupRule(54L, null, false);

        assertFalse(response.enabled());
        assertEquals(30, response.offsetMinutes());
    }

    /**
     * Checks that both fields are updated when both are supplied.
     */
    @Test
    void updatePopupRuleChangesBothFields() {
        AppUser user = buildUser(15L);
        ReminderRule rule = buildRule(55L, user, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findById(55L)).thenReturn(Optional.of(rule));
        when(reminderRuleRepository.save(any(ReminderRule.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ReminderRuleResponse response = reminderRuleService.updatePopupRule(55L, 1440, false);

        assertEquals(1440, response.offsetMinutes());
        assertFalse(response.enabled());
    }

    /**
     * Checks that updating a rule belonging to a different user is rejected.
     */
    @Test
    void updatePopupRuleRejectsOtherUsersRule() {
        AppUser requestUser = buildUser(16L);
        AppUser otherUser = buildUser(99L);
        ReminderRule rule = buildRule(56L, otherUser, 30, true);

        when(currentUserService.getDefaultUser()).thenReturn(requestUser);
        when(reminderRuleRepository.findById(56L)).thenReturn(Optional.of(rule));

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> reminderRuleService.updatePopupRule(56L, 60, null)
        );

        assertEquals("Reminder rule not found", ex.getMessage());
        verify(reminderRuleRepository, never()).save(any(ReminderRule.class));
    }

    /**
     * Checks that updating a non-existent rule is rejected.
     */
    @Test
    void updatePopupRuleRejectsUnknownId() {
        AppUser user = buildUser(17L);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderRuleRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(
                IllegalArgumentException.class,
                () -> reminderRuleService.updatePopupRule(999L, 15, null)
        );

        verify(reminderRuleRepository, never()).save(any(ReminderRule.class));
    }

    private AppUser buildUser(Long id) {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        user.setCanvasId(id + 1000);
        user.setFullName("Test User");
        user.setEmail("student@example.com");
        return user;
    }

    private ReminderRule buildRule(Long id, AppUser user, int offsetMinutes, boolean enabled) {
        ReminderRule rule = new ReminderRule();
        ReflectionTestUtils.setField(rule, "id", id);
        rule.setUser(user);
        rule.setChannel("in_app_popup");
        rule.setOffsetMinutes(offsetMinutes);
        rule.setEnabled(enabled);
        return rule;
    }
}
