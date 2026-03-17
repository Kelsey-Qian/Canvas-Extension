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

/**
 * Handles todo creation, retrieval, and completion updates.
 */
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

    /**
     * Returns todos for the current default user ordered by due date.
     *
     * @return todo response payloads
     */
    @Transactional(readOnly = true)
    public List<TodoResponse> getTodos() {
        AppUser user = currentUserService.getDefaultUser();
        return todoItemRepository.findByUserIdOrderByDueAtAscCreatedAtAsc(user.getId())
                .stream()
                .map(this::toResponse)
                .toList();
    }

    /**
     * Creates a custom todo item and optionally links it to a course.
     *
     * @param request todo creation payload
     * @return persisted todo response
     */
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

    /**
     * Marks a todo as completed and records the completion timestamp.
     *
     * @param todoId identifier of the todo to update
     * @return updated todo response
     */
    @Transactional
    public TodoResponse markComplete(Long todoId) {
        TodoItem todoItem = todoItemRepository.findById(todoId)
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));
        todoItem.setStatus("completed");
        todoItem.setCompletedAt(LocalDateTime.now());
        return toResponse(todoItemRepository.save(todoItem));
    }

    /**
     * Converts a todo entity into the response payload used by the frontend.
     */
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

    /**
     * Parses an ISO-8601 local datetime string or returns {@code null} when the
     * client omitted a due date.
     */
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
