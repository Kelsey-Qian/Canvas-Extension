package com.chatbot.service;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ReminderDelivery;
import com.chatbot.entity.ReminderRule;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.ReminderDeliveryRepository;
import com.chatbot.repository.ReminderRuleRepository;
import com.chatbot.repository.TodoItemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

/**
 * Handles reminder delivery scheduling, active popup retrieval,
 * and popup dismissal.
 *
 * <p>Reminder deliveries are generated from incomplete to-do items that have a
 * due date and at least one enabled reminder rule. Each rule and to-do pair
 * produces at most one delivery entry so the student is never notified more
 * than once per item per rule. The scheduled method runs automatically in the
 * background and is also called on demand before returning the active popup
 * list so newly due reminders appear without waiting for the next cycle.
 */
@Service
public class ReminderService {

    private static final Logger log = LoggerFactory.getLogger(ReminderService.class);
    private static final String POPUP_CHANNEL = "in_app_popup";
    private static final int DEFAULT_POPUP_OFFSET_MINUTES = 30;
    private static final int IMMEDIATE_REMINDER_OFFSET_MINUTES = -1;

    private final TodoItemRepository todoItemRepository;
    private final ReminderRuleRepository reminderRuleRepository;
    private final ReminderDeliveryRepository reminderDeliveryRepository;
    private final CurrentUserService currentUserService;
    private final ReminderCanvasSyncService reminderCanvasSyncService;

    public ReminderService(
            TodoItemRepository todoItemRepository,
            ReminderRuleRepository reminderRuleRepository,
            ReminderDeliveryRepository reminderDeliveryRepository,
            CurrentUserService currentUserService,
            ReminderCanvasSyncService reminderCanvasSyncService
    ) {
        this.todoItemRepository = todoItemRepository;
        this.reminderRuleRepository = reminderRuleRepository;
        this.reminderDeliveryRepository = reminderDeliveryRepository;
        this.currentUserService = currentUserService;
        this.reminderCanvasSyncService = reminderCanvasSyncService;
    }

    /**
     * Returns popup reminders that are currently due for the current user.
     *
     * <p>Delivery entries are generated for any to-do items that are missing
     * them before the active list is read. This guarantees that reminders
     * created since the last scheduled run are included in the response without
     * requiring the client to wait for the next background cycle.
     *
     * @return active in-app popup reminders ready for display, ordered by scheduled time
     */
    @Transactional
    public List<ReminderResponse> getActivePopupReminders(String canvasToken) {
        AppUser user = currentUserService.getDefaultUser();
        ensurePopupRuleExists(user);
        reminderCanvasSyncService.syncTodoAssignments(user, canvasToken);

        // Generate any missing delivery entries before reading the active list
        // so reminders for recently added to-do items are immediately visible.
        scheduleReminderDeliveries();

        List<ReminderResponse> active = reminderDeliveryRepository
                .findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
                        user.getId(), POPUP_CHANNEL, LocalDateTime.now(ZoneOffset.UTC)
                )
                .stream()
                .map(this::toResponse)
                .toList();

        log.debug("Returning {} active popup reminder(s) for user {}", active.size(), user.getId());
        return active;
    }

    /**
     * Marks one popup reminder as dismissed for the current user.
     *
     * <p>The delivery is located using both the delivery identifier and the
     * current user identifier so a student cannot dismiss another user's
     * reminder by guessing an ID. The lookup also filters on channel and
     * sent-at being null so only an unsent popup reminder can be dismissed.
     *
     * @param deliveryId identifier of the reminder delivery entry to dismiss
     * @return the updated reminder response after the dismissal is recorded
     * @throws IllegalArgumentException when the delivery does not exist, belongs
     *         to a different user, is not a popup reminder, or has already been handled
     */
    @Transactional
    public ReminderResponse dismissPopupReminder(Long deliveryId) {
        AppUser user = currentUserService.getDefaultUser();

        ReminderDelivery delivery = reminderDeliveryRepository
                .findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                        deliveryId, user.getId(), POPUP_CHANNEL
                )
                .orElseThrow(() -> {
                    log.warn(
                            "Dismiss rejected: delivery {} not found or already handled for user {}",
                            deliveryId,
                            user.getId()
                    );
                    return new IllegalArgumentException("Active popup reminder not found");
                });

        delivery.setStatus("dismissed");
        delivery.setSentAt(LocalDateTime.now(ZoneOffset.UTC));
        ReminderDelivery saved = reminderDeliveryRepository.save(delivery);

        log.info("Reminder delivery {} dismissed for user {}", deliveryId, user.getId());
        return toResponse(saved);
    }

    /**
     * Creates reminder delivery records for incomplete to-do items that have
     * due dates and at least one enabled reminder rule.
     *
     * <p>This method runs automatically at the interval configured by
     * {@code app.reminders.poll-ms} (default 60 seconds). It is also called on
     * demand by {@link #getActivePopupReminders()} so freshly created to-do
     * items receive delivery entries immediately. Each rule and to-do pair
     * produces at most one delivery entry; existing entries are never modified
     * or duplicated.
     */
    @Scheduled(fixedDelayString = "${app.reminders.poll-ms:60000}")
    @Transactional
    public void scheduleReminderDeliveries() {
        List<TodoItem> todoItems = todoItemRepository
                .findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed");
        int created = 0;

        for (TodoItem todoItem : todoItems) {
            if (!todoItem.isReminderEnabled()) {
                // Skip to-do items for which the student has disabled reminders.
                continue;
            }

            ensurePopupRuleExists(todoItem.getUser());
            List<ReminderRule> rules = reminderRuleRepository
                    .findByUserIdAndEnabledTrue(todoItem.getUser().getId());
            for (ReminderRule rule : rules) {
                if (scheduleDelivery(rule, todoItem)) {
                    created++;
                }
            }
        }

        if (created > 0) {
            log.info("Scheduled {} new reminder delivery entry(ies)", created);
        }
    }

    /**
     * Creates one reminder delivery entry for the given rule and to-do item if
     * no entry already exists for that pair.
     *
     * <p>The scheduled time is calculated by subtracting the rule's offset from
     * the to-do due date so the reminder fires the configured number of minutes
     * before the deadline. No action is taken when a delivery already exists,
     * which prevents duplicate notifications for items that were processed in a
     * previous scheduling run.
     *
     * @param rule     the reminder rule that determines channel and offset
     * @param todoItem the to-do item for which the delivery is being scheduled
     * @return {@code true} if a new delivery entry was created, {@code false} if
     *         one already existed for this rule and to-do pair
     */
    private boolean scheduleDelivery(ReminderRule rule, TodoItem todoItem) {
        LocalDateTime scheduledFor = calculateScheduledFor(rule, todoItem);
        if (scheduledFor == null) {
            return false;
        }
        Optional<ReminderDelivery> existingDelivery = reminderDeliveryRepository
                .findByReminderRuleIdAndTodoItemId(rule.getId(), todoItem.getId());
        if (existingDelivery.isPresent()) {
            ReminderDelivery delivery = existingDelivery.get();
            // ylim76: allow demo-time interval changes such as "Immediately" to
            // move an unsent reminder forward without creating duplicate rows.
            if (delivery.getSentAt() == null
                    && delivery.getScheduledFor() != null
                    && !delivery.getScheduledFor().equals(scheduledFor)) {
                delivery.setScheduledFor(scheduledFor);
                reminderDeliveryRepository.save(delivery);
            }
            return false;
        }

        ReminderDelivery delivery = new ReminderDelivery();
        delivery.setReminderRule(rule);
        delivery.setTodoItem(todoItem);
        delivery.setScheduledFor(scheduledFor);
        delivery.setStatus("pending");
        reminderDeliveryRepository.save(delivery);
        return true;
    }

    /**
     * Computes when one reminder delivery should become active for a to-do item.
     *
     * <p>Most reminder rules schedule relative to the due date. The demo-only
     * "Immediately" option uses {@code -1} as a sentinel so the reminder banner
     * becomes active right away instead of waiting for the due-date window.
     *
     * @param rule     the reminder rule that defines the timing strategy
     * @param todoItem the to-do item associated with the reminder
     * @return the timestamp when this reminder should become visible
     */
    private LocalDateTime calculateScheduledFor(ReminderRule rule, TodoItem todoItem) {
        if (rule.getOffsetMinutes() == IMMEDIATE_REMINDER_OFFSET_MINUTES) {
            return LocalDateTime.now(ZoneOffset.UTC);
        }
        LocalDateTime dueAt = todoItem.getDueAt();
        if (dueAt == null) {
            // Skip scheduling: a todo without a due date should not trigger
            // an immediate reminder (and the repository query already excludes
            // nulls, so this only guards against races / legacy rows).
            return null;
        }
        return dueAt.minusMinutes(rule.getOffsetMinutes());
    }

    private ReminderRule ensurePopupRuleExists(AppUser user) {
        return reminderRuleRepository.findByUserIdAndChannel(user.getId(), POPUP_CHANNEL)
                .orElseGet(() -> {
                    ReminderRule defaultRule = new ReminderRule();
                    defaultRule.setUser(user);
                    defaultRule.setChannel(POPUP_CHANNEL);
                    defaultRule.setOffsetMinutes(DEFAULT_POPUP_OFFSET_MINUTES);
                    defaultRule.setEnabled(true);
                    return reminderRuleRepository.save(defaultRule);
                });
    }

    /**
     * Converts a reminder delivery entity into the API response shape used by
     * the extension client.
     *
     * @param delivery the delivery entity to convert
     * @return a response record containing all fields the extension needs to
     *         render and dismiss the reminder banner
     */
    private ReminderResponse toResponse(ReminderDelivery delivery) {
        TodoItem todoItem = delivery.getTodoItem();
        return new ReminderResponse(
                delivery.getId(),
                delivery.getReminderRule().getChannel(),
                delivery.getScheduledFor().toString(),
                todoItem.getId(),
                todoItem.getTitle(),
                todoItem.getDueAt() == null ? null : todoItem.getDueAt().toString(),
                todoItem.getCourse() == null ? null : todoItem.getCourse().getCourseName(),
                delivery.getStatus()
        );
    }
}
