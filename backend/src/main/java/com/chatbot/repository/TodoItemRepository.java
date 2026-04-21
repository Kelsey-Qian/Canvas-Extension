package com.chatbot.repository;

import com.chatbot.entity.TodoItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.time.LocalDateTime;
import java.util.Optional;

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

    /**
     * Finds one todo linked to a specific assignment for a specific user.
     *
     * @param userId local user identifier
     * @param assignmentId local assignment identifier
     * @return matching todo when present
     */
    Optional<TodoItem> findByUserIdAndAssignmentId(Long userId, Long assignmentId);

    /**
     * Finds one todo by id scoped to a specific user.
     *
     * @param id todo identifier
     * @param userId local user identifier
     * @return matching todo when present
     */
    Optional<TodoItem> findByIdAndUserId(Long id, Long userId);

    /**
     * Finds one todo by user, source type, and details field.
     *
     * @param userId local user identifier
     * @param sourceType source marker for todo rows
     * @param details details value (used as URL for Canvas-backed tasks)
     * @return matching todo when present
     */
    Optional<TodoItem> findByUserIdAndSourceTypeAndDetails(Long userId, String sourceType, String details);

    /**
     * Deletes expired todos (with due dates in the past) for one user.
     *
     * @param userId local user identifier
     * @param dueAt cutoff datetime
     * @return number of deleted rows
     */
    long deleteByUserIdAndDueAtBefore(Long userId, LocalDateTime dueAt);

    /**
     * Deletes all expired todos across users.
     *
     * @param dueAt cutoff datetime
     * @return number of deleted rows
     */
    long deleteByDueAtBefore(LocalDateTime dueAt);
}
