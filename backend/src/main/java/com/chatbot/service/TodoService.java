package com.chatbot.service;

import com.chatbot.dto.TodoRequest;
import com.chatbot.dto.TodoResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.Course;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.CourseRepository;
import com.chatbot.repository.TodoItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;

@Service
public class TodoService {

    private final TodoItemRepository todoItemRepository;
    private final CourseRepository courseRepository;
    private final CurrentUserService currentUserService;

    public TodoService(
            TodoItemRepository todoItemRepository,
            CourseRepository courseRepository,
            CurrentUserService currentUserService
    ) {
        this.todoItemRepository = todoItemRepository;
        this.courseRepository = courseRepository;
        this.currentUserService = currentUserService;
    }

    @Transactional(readOnly = true)
    public List<TodoResponse> getTodos() {
        AppUser user = currentUserService.getDefaultUser();
        return todoItemRepository.findByUserIdOrderByDueAtAscCreatedAtAsc(user.getId())
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public TodoResponse createTodo(TodoRequest request) {
        AppUser user = currentUserService.getDefaultUser();

        TodoItem todoItem = new TodoItem();
        todoItem.setUser(user);
        todoItem.setSourceType("custom");
        todoItem.setTitle(request.title());
        todoItem.setDetails(request.details());
        todoItem.setPriority(request.priority() == null || request.priority().isBlank() ? "medium" : request.priority());
        todoItem.setStatus("pending");
        todoItem.setReminderEnabled(request.reminderEnabled());
        todoItem.setDueAt(parseDateTime(request.dueAt()));

        if (request.courseId() != null) {
            Course course = courseRepository.findById(request.courseId())
                    .orElseThrow(() -> new IllegalArgumentException("Course not found"));
            todoItem.setCourse(course);
        }

        return toResponse(todoItemRepository.save(todoItem));
    }

    @Transactional
    public TodoResponse markComplete(Long todoId) {
        TodoItem todoItem = todoItemRepository.findById(todoId)
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));
        todoItem.setStatus("completed");
        todoItem.setCompletedAt(LocalDateTime.now());
        return toResponse(todoItemRepository.save(todoItem));
    }

    public TodoResponse toResponse(TodoItem todoItem) {
        return new TodoResponse(
                todoItem.getId(),
                todoItem.getTitle(),
                todoItem.getDetails(),
                todoItem.getSourceType(),
                todoItem.getStatus(),
                todoItem.getPriority(),
                todoItem.getDueAt() == null ? null : todoItem.getDueAt().toString(),
                todoItem.isReminderEnabled(),
                todoItem.getCourse() == null ? null : todoItem.getCourse().getId(),
                todoItem.getCourse() == null ? null : todoItem.getCourse().getCourseName(),
                todoItem.getAssignment() == null ? null : todoItem.getAssignment().getId()
        );
    }

    private LocalDateTime parseDateTime(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalDateTime.parse(value);
        } catch (DateTimeParseException exception) {
            throw new IllegalArgumentException("Invalid dueAt format. Use ISO-8601 LocalDateTime.");
        }
    }
}
