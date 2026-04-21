package com.chatbot.service;

import com.chatbot.dto.ReminderRuleResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ReminderRule;
import com.chatbot.repository.ReminderRuleRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles reminder rule retrieval, default seeding, and rule updates.
 *
 * <p>When the current user has no in-app popup rule yet, {@link #getPopupRule()}
 * seeds a default 30-minute rule automatically so the reminder banner works
 * out of the box without any manual configuration.
 */
@Service
public class ReminderRuleService {

    private static final Logger log = LoggerFactory.getLogger(ReminderRuleService.class);
    private static final String POPUP_CHANNEL = "in_app_popup";
    private static final int DEFAULT_POPUP_OFFSET_MINUTES = 30;

    private final ReminderRuleRepository reminderRuleRepository;
    private final CurrentUserService currentUserService;

    public ReminderRuleService(
            ReminderRuleRepository reminderRuleRepository,
            CurrentUserService currentUserService
    ) {
        this.reminderRuleRepository = reminderRuleRepository;
        this.currentUserService = currentUserService;
    }

    /**
     * Returns the current user's in-app popup reminder rule.
     *
     * <p>When no rule exists yet a default 30-minute rule is created and
     * persisted automatically so the reminder banner works immediately after
     * the extension is installed without any manual database setup.
     *
     * @return the popup reminder rule for the current user
     */
    @Transactional
    public ReminderRuleResponse getPopupRule() {
        AppUser user = currentUserService.getDefaultUser();
        ReminderRule rule = ensurePopupRuleExists(user);
        return toResponse(rule);
    }

    /**
     * Updates the {@code offsetMinutes} and/or {@code enabled} fields of an
     * existing popup reminder rule.
     *
     * <p>Only non-null fields in the request are applied so the caller can
     * change a single field without supplying the other. The rule must belong
     * to the current user; an attempt to update another user's rule is rejected
     * with an {@link IllegalArgumentException}.
     *
     * @param id            identifier of the rule to update
     * @param offsetMinutes new offset in minutes, or {@code null} to keep current value
     * @param enabled       new enabled state, or {@code null} to keep current value
     * @return the updated reminder rule response
     * @throws IllegalArgumentException when the rule does not exist or belongs
     *         to a different user
     */
    @Transactional
    public ReminderRuleResponse updatePopupRule(Long id, Integer offsetMinutes, Boolean enabled) {
        AppUser user = currentUserService.getDefaultUser();

        ReminderRule rule = reminderRuleRepository.findById(id)
                .filter(r -> r.getUser().getId().equals(user.getId()))
                .orElseThrow(() -> {
                    log.warn("Update rejected: rule {} not found for user {}", id, user.getId());
                    return new IllegalArgumentException("Reminder rule not found");
                });

        if (offsetMinutes != null) {
            rule.setOffsetMinutes(offsetMinutes);
        }
        if (enabled != null) {
            rule.setEnabled(enabled);
        }

        ReminderRule saved = reminderRuleRepository.save(rule);
        log.info(
                "Updated reminder rule {} for user {}: offsetMinutes={} enabled={}",
                id, user.getId(), saved.getOffsetMinutes(), saved.isEnabled()
        );
        return toResponse(saved);
    }

    /**
     * Returns the existing popup rule for the user, or creates and saves a
     * default 30-minute rule when none is present.
     *
     * @param user the user whose rule is needed
     * @return existing or newly created popup reminder rule
     */
    private ReminderRule ensurePopupRuleExists(AppUser user) {
        return reminderRuleRepository.findByUserIdAndChannel(user.getId(), POPUP_CHANNEL)
                .orElseGet(() -> {
                    ReminderRule defaultRule = new ReminderRule();
                    defaultRule.setUser(user);
                    defaultRule.setChannel(POPUP_CHANNEL);
                    defaultRule.setOffsetMinutes(DEFAULT_POPUP_OFFSET_MINUTES);
                    defaultRule.setEnabled(true);
                    ReminderRule saved = reminderRuleRepository.save(defaultRule);
                    log.info("Created default popup reminder rule for user {}", user.getId());
                    return saved;
                });
    }

    private ReminderRuleResponse toResponse(ReminderRule rule) {
        return new ReminderRuleResponse(
                rule.getId(),
                rule.getChannel(),
                rule.getOffsetMinutes(),
                rule.isEnabled()
        );
    }
}
