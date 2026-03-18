package com.chatbot.repository;

import com.chatbot.entity.ReminderDelivery;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Repository for scheduled reminder deliveries.
 */
public interface ReminderDeliveryRepository extends JpaRepository<ReminderDelivery, Long> {
    /**
     * Looks up an existing reminder delivery for a specific rule and todo pair.
     */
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
     * Returns due reminder deliveries for a user and delivery channel.
     */
    List<ReminderDelivery> findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            Long userId, String channel, LocalDateTime threshold
    );

    /**
     * Returns due reminder deliveries for a delivery channel across users.
     */
    List<ReminderDelivery> findByReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            String channel, LocalDateTime threshold
    );
}
