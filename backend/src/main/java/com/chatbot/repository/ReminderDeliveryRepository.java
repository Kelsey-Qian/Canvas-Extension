package com.chatbot.repository;

import com.chatbot.entity.ReminderDelivery;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface ReminderDeliveryRepository extends JpaRepository<ReminderDelivery, Long> {
    Optional<ReminderDelivery> findByReminderRuleIdAndTodoItemId(Long reminderRuleId, Long todoItemId);
    List<ReminderDelivery> findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            Long userId, String channel, LocalDateTime threshold
    );
    List<ReminderDelivery> findByReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
            String channel, LocalDateTime threshold
    );
}
