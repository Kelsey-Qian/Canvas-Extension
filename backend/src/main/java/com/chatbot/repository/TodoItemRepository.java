package com.chatbot.repository;

import com.chatbot.entity.TodoItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TodoItemRepository extends JpaRepository<TodoItem, Long> {
    List<TodoItem> findByUserIdOrderByDueAtAscCreatedAtAsc(Long userId);
    List<TodoItem> findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc(String status);
}
