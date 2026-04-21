package com.chatbot.repository;

import com.chatbot.entity.ReminderRule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Repository for per-user reminder rules.
 */
public interface ReminderRuleRepository extends JpaRepository<ReminderRule, Long> {
    /**
     * Returns enabled reminder rules for a user.
     *
     * @param userId local user identifier
     * @return enabled reminder rules
     */
    List<ReminderRule> findByUserIdAndEnabledTrue(Long userId);

    /**
     * Returns one reminder rule for a user and delivery channel when present.
     *
     * @param userId local user identifier
     * @param channel reminder delivery channel such as {@code in_app_popup}
     * @return matching reminder rule
     */
    Optional<ReminderRule> findByUserIdAndChannel(Long userId, String channel);
}
