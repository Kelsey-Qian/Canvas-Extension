package com.chatbot.service;

import com.chatbot.dto.TodoRequest;
import com.chatbot.dto.TodoResponse;
import com.chatbot.dto.CanvasTaskStatusRequest;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.Course;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.CourseRepository;
import com.chatbot.repository.TodoItemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/**
 * Handles todo creation, retrieval, and completion updates.
 */
@Service
public class TodoService {
    private static final Logger log = LoggerFactory.getLogger(TodoService.class);
    private static final String CANVAS_EXTERNAL_SOURCE_TYPE = "canvas_external";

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
    @Transactional
    public List<TodoResponse> getTodos() {
        AppUser user = currentUserService.getDefaultUser();
        todoItemRepository.deleteByUserIdAndDueAtBefore(user.getId(), LocalDateTime.now());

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
        } else if (request.courseName() != null && !request.courseName().isBlank()) {
            todoItem.setCourse(resolveManualCourse(request.courseName()));
        }

        return toResponse(todoItemRepository.save(todoItem));
    }

    /**
     * Updates a custom todo item for the current user.
     *
     * @param todoId identifier of the todo to update
     * @param request todo update payload
     * @return updated todo response
     */
    @Transactional
    public TodoResponse updateTodo(Long todoId, TodoRequest request) {
        AppUser user = currentUserService.getDefaultUser();
        TodoItem todoItem = todoItemRepository.findByIdAndUserId(todoId, user.getId())
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));

        if (todoItem.getSourceType() != null && !todoItem.getSourceType().isBlank() && !"custom".equals(todoItem.getSourceType())) {
            throw new IllegalArgumentException("Only custom todos can be edited");
        }
        if (todoItem.getSourceType() == null || todoItem.getSourceType().isBlank()) {
            todoItem.setSourceType("custom");
        }

        todoItem.setTitle(request.title());
        todoItem.setDetails(request.details());
        todoItem.setPriority(request.priority() == null || request.priority().isBlank() ? "medium" : request.priority());
        todoItem.setReminderEnabled(request.reminderEnabled());
        todoItem.setDueAt(parseDateTime(request.dueAt()));

        if (request.courseId() != null) {
            Course course = courseRepository.findById(request.courseId())
                    .orElseThrow(() -> new IllegalArgumentException("Course not found"));
            todoItem.setCourse(course);
        } else if (request.courseName() != null && !request.courseName().isBlank()) {
            todoItem.setCourse(resolveManualCourse(request.courseName()));
        } else {
            todoItem.setCourse(null);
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
        AppUser user = currentUserService.getDefaultUser();
        TodoItem todoItem = todoItemRepository.findByIdAndUserId(todoId, user.getId())
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));
        todoItem.setStatus("completed");
        todoItem.setCompletedAt(LocalDateTime.now());
        return toResponse(todoItemRepository.save(todoItem));
    }

    /**
     * Marks a todo as incomplete and clears the completion timestamp.
     *
     * @param todoId identifier of the todo to update
     * @return updated todo response
     */
    @Transactional
    public TodoResponse markIncomplete(Long todoId) {
        AppUser user = currentUserService.getDefaultUser();
        TodoItem todoItem = todoItemRepository.findByIdAndUserId(todoId, user.getId())
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));
        todoItem.setStatus("pending");
        todoItem.setCompletedAt(null);
        return toResponse(todoItemRepository.save(todoItem));
    }

    /**
     * Upserts completion status for a Canvas task identified by URL.
     *
     * @param request Canvas task status payload
     * @return persisted todo response
     */
    @Transactional
    public TodoResponse upsertCanvasTaskStatus(CanvasTaskStatusRequest request) {
        if (request.url() == null || request.url().isBlank()) {
            throw new IllegalArgumentException("Canvas task URL is required");
        }

        AppUser user = currentUserService.getDefaultUser();
        TodoItem todoItem = todoItemRepository.findByUserIdAndSourceTypeAndDetails(
                user.getId(),
                CANVAS_EXTERNAL_SOURCE_TYPE,
                request.url().trim()
        ).orElseGet(TodoItem::new);

        todoItem.setUser(user);
        todoItem.setSourceType(CANVAS_EXTERNAL_SOURCE_TYPE);
        todoItem.setTitle(request.title() == null || request.title().isBlank() ? "Untitled" : request.title().trim());
        todoItem.setDetails(request.url().trim());
        todoItem.setPriority("medium");
        todoItem.setReminderEnabled(false);
        todoItem.setDueAt(parseDateTime(request.dueAt()));

        if (request.courseName() != null && !request.courseName().isBlank()) {
            todoItem.setCourse(resolveManualCourse(request.courseName()));
        }

        if (request.completed()) {
            todoItem.setStatus("completed");
            todoItem.setCompletedAt(LocalDateTime.now());
        } else {
            todoItem.setStatus("pending");
            todoItem.setCompletedAt(null);
        }

        return toResponse(todoItemRepository.save(todoItem));
    }

    /**
     * Deletes one todo item for the current user.
     *
     * @param todoId identifier of the todo to delete
     */
    @Transactional
    public void deleteTodo(Long todoId) {
        AppUser user = currentUserService.getDefaultUser();
        TodoItem todoItem = todoItemRepository.findByIdAndUserId(todoId, user.getId())
                .orElseThrow(() -> new IllegalArgumentException("Todo not found"));
        todoItemRepository.delete(todoItem);
    }

    /**
     * Purges expired todo items from the database on a fixed interval.
     */
    @Scheduled(fixedDelayString = "${app.todos.expiry-cleanup-ms:60000}")
    @Transactional
    public void purgeExpiredTodos() {
        long deleted = todoItemRepository.deleteByDueAtBefore(LocalDateTime.now());
        if (deleted > 0) {
            log.info("Deleted {} expired todo item(s)", deleted);
        }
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
            try {
                return OffsetDateTime.parse(value).toLocalDateTime();
            } catch (DateTimeParseException nestedException) {
                throw new IllegalArgumentException("Invalid dueAt format. Use ISO-8601 date time.");
            }
        }
    }

    /**
     * Resolves a manual course name to a local course row by using a deterministic
     * synthetic Canvas course id.
     */
    private Course resolveManualCourse(String courseName) {
        String normalized = courseName.trim();
        long syntheticId = buildSyntheticCourseId(normalized);

        Course course = courseRepository.findByCanvasCourseId(syntheticId)
                .orElseGet(Course::new);
        course.setCanvasCourseId(syntheticId);
        course.setCourseName(normalized);
        course.setCourseCode(normalized);
        course.setLastSynced(LocalDateTime.now());
        return courseRepository.save(course);
    }

    private long buildSyntheticCourseId(String courseName) {
        UUID uuid = UUID.nameUUIDFromBytes(courseName.toLowerCase().getBytes(StandardCharsets.UTF_8));
        long raw = uuid.getMostSignificantBits() ^ uuid.getLeastSignificantBits();
        long synthetic = -Math.abs(raw);
        return synthetic == 0 ? -1 : synthetic;
    }
}
