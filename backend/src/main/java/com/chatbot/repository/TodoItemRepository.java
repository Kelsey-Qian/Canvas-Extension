package com.chatbot.repository;

import com.chatbot.entity.TodoItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository for persisted todo items.
 */
public interface TodoItemRepository extends JpaRepository<TodoItem, Long> {
    /**
     * Returns a user's todos ordered by due date and creation time.
     *
     * @param userId local user identifier
     * @return ordered todo items
     */
    List<TodoItem> findByUserIdOrderByDueAtAscCreatedAtAsc(Long userId);

    /**
     * Returns incomplete todos that still have due dates, ordered by urgency.
     *
     * @param status status value to exclude, usually {@code completed}
     * @return due todo items eligible for reminder scheduling
     */
    List<TodoItem> findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc(String status);
}
