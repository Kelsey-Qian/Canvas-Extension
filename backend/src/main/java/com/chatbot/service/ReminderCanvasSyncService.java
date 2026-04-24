package com.chatbot.service;

import com.chatbot.entity.AppUser;
import com.chatbot.entity.Assignment;
import com.chatbot.entity.Course;
import com.chatbot.entity.TodoItem;
import com.chatbot.model.CanvasTodoItem;
import com.chatbot.repository.AssignmentRepository;
import com.chatbot.repository.CourseRepository;
import com.chatbot.repository.TodoItemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Synchronizes Canvas todo assignments into local reminder-owned tables.
 */
@Service
public class ReminderCanvasSyncService {

    private static final Logger log = LoggerFactory.getLogger(ReminderCanvasSyncService.class);
    private static final String CANVAS_TODO_URL = "/users/self/todo?per_page=100";

    private final RestTemplate restTemplate;
    private final CourseRepository courseRepository;
    private final AssignmentRepository assignmentRepository;
    private final TodoItemRepository todoItemRepository;

    @Value("${canvas.api.base-url}")
    private String baseUrl;

    public ReminderCanvasSyncService(
            RestTemplateBuilder restTemplateBuilder,
            CourseRepository courseRepository,
            AssignmentRepository assignmentRepository,
            TodoItemRepository todoItemRepository
    ) {
        this.restTemplate = restTemplateBuilder.build();
        this.courseRepository = courseRepository;
        this.assignmentRepository = assignmentRepository;
        this.todoItemRepository = todoItemRepository;
    }

    /**
     * Fetches due Canvas assignments with the shared user token and upserts them
     * into the local reminder tables so the existing scheduler can create
     * reminder deliveries without depending on teammate-owned todo code.
     *
     * @param user current local user
     * @param canvasToken shared Canvas token forwarded by the extension
     */
    @Transactional
    public void syncTodoAssignments(AppUser user, String canvasToken) {
        if (canvasToken == null || canvasToken.isBlank()) {
            return;
        }

        List<CanvasTodoItem> remoteItems = fetchTodoItems(canvasToken);
        int syncedCount = 0;

        for (CanvasTodoItem remoteItem : remoteItems) {
            if (!isSchedulableAssignment(remoteItem)) {
                continue;
            }

            Long canvasCourseId = resolveCanvasCourseId(remoteItem);
            if (canvasCourseId == null) {
                log.debug("Skipping Canvas todo {} because course id is missing", remoteItem.id());
                continue;
            }

            Course course = upsertCourse(canvasCourseId, remoteItem.contextName());
            Assignment assignment = upsertAssignment(course, remoteItem.assignment());
            upsertTodoItem(user, course, assignment);
            syncedCount++;
        }

        if (syncedCount > 0) {
            log.info(
                    "Synced {} Canvas reminder todo item(s) for user {}",
                    syncedCount,
                    user.getId()
            );
        }
    }

    private List<CanvasTodoItem> fetchTodoItems(String canvasToken) {
        List<CanvasTodoItem> allItems = new ArrayList<>();
        String nextUrl = baseUrl + CANVAS_TODO_URL;

        while (nextUrl != null) {
            ResponseEntity<List<CanvasTodoItem>> response = restTemplate.exchange(
                    nextUrl,
                    HttpMethod.GET,
                    new HttpEntity<>(buildHeaders(canvasToken)),
                    new ParameterizedTypeReference<List<CanvasTodoItem>>() {
                    }
            );

            List<CanvasTodoItem> pageItems = response.getBody();
            if (pageItems != null) {
                allItems.addAll(pageItems);
            }
            nextUrl = extractNextPageUrl(response.getHeaders().getFirst(HttpHeaders.LINK));
        }

        return allItems;
    }

    private HttpHeaders buildHeaders(String canvasToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(canvasToken);
        headers.set("Content-Type", "application/json");
        return headers;
    }

    private boolean isSchedulableAssignment(CanvasTodoItem remoteItem) {
        if (remoteItem.assignment() == null || remoteItem.assignment().dueAt() == null) {
            return false;
        }

        return "assignment".equals(remoteItem.type()) || "submitting".equals(remoteItem.type());
    }

    private Long resolveCanvasCourseId(CanvasTodoItem remoteItem) {
        if (remoteItem.courseId() != null) {
            return remoteItem.courseId();
        }
        if (remoteItem.assignment() != null) {
            return remoteItem.assignment().courseId();
        }
        return null;
    }

    private Course upsertCourse(Long canvasCourseId, String contextName) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
                .orElseGet(Course::new);
        course.setCanvasCourseId(canvasCourseId);
        course.setCourseName(
                contextName == null || contextName.isBlank() ? "Canvas Course" : contextName
        );
        course.setLastSynced(LocalDateTime.now());
        return courseRepository.save(course);
    }

    private Assignment upsertAssignment(
            Course course,
            CanvasTodoItem.CanvasAssignment remoteAssignment
    ) {
        Assignment assignment = assignmentRepository
                .findByCourseIdAndCanvasAssignmentId(course.getId(), remoteAssignment.id())
                .orElseGet(Assignment::new);

        assignment.setCourse(course);
        assignment.setCanvasAssignmentId(remoteAssignment.id());
        assignment.setTitle(remoteAssignment.name() == null || remoteAssignment.name().isBlank()
                ? "Untitled assignment"
                : remoteAssignment.name());
        assignment.setDescription(remoteAssignment.description());
        assignment.setDueAt(parseCanvasDateTime(remoteAssignment.dueAt()));
        assignment.setHtmlUrl(remoteAssignment.htmlUrl());
        return assignmentRepository.save(assignment);
    }

    private void upsertTodoItem(AppUser user, Course course, Assignment assignment) {
        Optional<TodoItem> existingTodo = todoItemRepository.findByUserIdAndAssignmentId(
                user.getId(),
                assignment.getId()
        );
        TodoItem todoItem = existingTodo.orElseGet(TodoItem::new);
        boolean isNewTodo = existingTodo.isEmpty();

        todoItem.setUser(user);
        todoItem.setCourse(course);
        todoItem.setAssignment(assignment);
        todoItem.setSourceType("canvas_assignment");
        todoItem.setTitle(assignment.getTitle());
        todoItem.setDetails(assignment.getHtmlUrl());
        todoItem.setDueAt(assignment.getDueAt());
        if (isNewTodo) {
            todoItem.setStatus("pending");
            todoItem.setPriority("high");
            todoItem.setReminderEnabled(true);
        }
        todoItemRepository.save(todoItem);
    }

    private LocalDateTime parseCanvasDateTime(String dueAt) {
        // Store the UTC wall-clock as a naive LocalDateTime. The extension
        // reinterprets these strings as UTC on read (by appending 'Z') so
        // that Canvas-sourced and user-created times share one convention.
        return OffsetDateTime.parse(dueAt).toLocalDateTime();
    }

    private String extractNextPageUrl(String linkHeader) {
        if (linkHeader == null || linkHeader.isBlank()) {
            return null;
        }

        for (String part : linkHeader.split(",")) {
            if (!part.contains("rel=\"next\"")) {
                continue;
            }
            int start = part.indexOf('<');
            int end = part.lastIndexOf('>');
            if (start >= 0 && end > start) {
                return part.substring(start + 1, end).trim();
            }
        }

        return null;
    }
}
