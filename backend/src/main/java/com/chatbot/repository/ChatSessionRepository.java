package com.chatbot.repository;

import com.chatbot.entity.ChatSession;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository for chat session containers.
 */
public interface ChatSessionRepository extends JpaRepository<ChatSession, Long> {
    /**
     * Returns a user's chat sessions ordered by most recently updated first.
     *
     * @param userId local user identifier
     * @return ordered chat sessions for that user
     */
    List<ChatSession> findByUserIdOrderByUpdatedAtDesc(Long userId);
}
