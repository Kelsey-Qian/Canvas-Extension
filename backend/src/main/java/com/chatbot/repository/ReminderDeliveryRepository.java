package com.chatbot.repository;

import com.chatbot.entity.ReminderDelivery;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface ReminderDeliveryRepository extends JpaRepository<ReminderDelivery, Long> {
    Optional<ReminderDelivery> findByReminderRuleIdAndTodoItemId(Long reminderRuleId, Long todoItemId);

    /**
     * Finds one popup reminder that the current user can still dismiss.
     *
     * This means the reminder must match the given id,
     * belong to the current user, use the popup channel,
     * and still be active.
     */
    Optional<ReminderDelivery> findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
            Long id, Long userId, String channel
    );

    /**
     * Finds popup reminders for one user that should already be shown now.
     *
     * These reminders are limited to one user, one channel,
     * and reminder times that are earlier than or equal to the given time.
     */
    List<ReminderDelivery> findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            Long userId, String channel, LocalDateTime threshold
    );

    /**
     * Finds reminders for one channel that are ready to be sent now.
     *
     * These reminders must be earlier than or equal to the given time
     * and must not have been handled yet.
     */
    List<ReminderDelivery> findByReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            String channel, LocalDateTime threshold
    );
}
