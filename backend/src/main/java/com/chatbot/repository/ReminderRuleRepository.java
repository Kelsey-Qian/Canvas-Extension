package com.chatbot.repository;

import com.chatbot.entity.ReminderRule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ReminderRuleRepository extends JpaRepository<ReminderRule, Long> {
    List<ReminderRule> findByUserIdAndEnabledTrue(Long userId);
}
