package com.chatbot.repository;

import com.chatbot.entity.ChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository for persisted chat messages.
 */
public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {
    /**
     * Returns session messages in chronological order.
     *
     * @param sessionId chat session identifier
     * @return ordered transcript entries
     */
    List<ChatMessage> findBySessionIdOrderByCreatedAtAsc(Long sessionId);
}
