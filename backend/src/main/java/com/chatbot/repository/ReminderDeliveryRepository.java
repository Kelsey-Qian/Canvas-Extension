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
