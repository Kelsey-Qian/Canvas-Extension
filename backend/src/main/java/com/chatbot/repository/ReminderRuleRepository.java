package com.chatbot.repository;

import com.chatbot.entity.ReminderRule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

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
}
