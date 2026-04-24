package com.chatbot.service;

import com.chatbot.entity.AppUser;
import com.chatbot.entity.Assignment;
import com.chatbot.entity.Course;
import com.chatbot.entity.TodoItem;
import com.chatbot.model.CanvasTodoItem;
import com.chatbot.repository.AssignmentRepository;
import com.chatbot.repository.CourseRepository;
import com.chatbot.repository.TodoItemRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Tests the reminder-owned Canvas sync flow.
 */
@ExtendWith(MockitoExtension.class)
class ReminderCanvasSyncServiceTest {

    @Mock
    private RestTemplateBuilder restTemplateBuilder;

    @Mock
    private RestTemplate restTemplate;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private AssignmentRepository assignmentRepository;

    @Mock
    private TodoItemRepository todoItemRepository;

    private ReminderCanvasSyncService reminderCanvasSyncService;

    @BeforeEach
    void setUp() {
        when(restTemplateBuilder.build()).thenReturn(restTemplate);
        reminderCanvasSyncService = new ReminderCanvasSyncService(
                restTemplateBuilder,
                courseRepository,
                assignmentRepository,
                todoItemRepository
        );
        ReflectionTestUtils.setField(
                reminderCanvasSyncService,
                "baseUrl",
                "https://canvas.wisc.edu/api/v1"
        );
    }

    @Test
    void syncTodoAssignmentsUpsertsCanvasAssignmentsIntoReminderTodos() {
        AppUser user = buildUser(11L);

        HttpHeaders headers = new HttpHeaders();
        ResponseEntity<List<CanvasTodoItem>> response = new ResponseEntity<>(
                buildRemoteTodoItems(),
                headers,
                org.springframework.http.HttpStatus.OK
        );

        when(restTemplate.exchange(
                eq("https://canvas.wisc.edu/api/v1/users/self/todo?per_page=100"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                any(ParameterizedTypeReference.class)
        )).thenReturn(response);

        when(courseRepository.findByCanvasCourseId(2001L)).thenReturn(Optional.empty());
        when(courseRepository.save(any(Course.class))).thenAnswer(invocation -> {
            Course saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 301L);
            return saved;
        });
        when(assignmentRepository.findByCourseIdAndCanvasAssignmentId(301L, 9001L))
                .thenReturn(Optional.empty());
        when(assignmentRepository.save(any(Assignment.class))).thenAnswer(invocation -> {
            Assignment saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 401L);
            return saved;
        });
        when(todoItemRepository.findByUserIdAndAssignmentId(11L, 401L))
                .thenReturn(Optional.empty());
        when(todoItemRepository.save(any(TodoItem.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        reminderCanvasSyncService.syncTodoAssignments(user, "shared-token");

        ArgumentCaptor<HttpEntity> requestCaptor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).exchange(
                eq("https://canvas.wisc.edu/api/v1/users/self/todo?per_page=100"),
                eq(HttpMethod.GET),
                requestCaptor.capture(),
                any(ParameterizedTypeReference.class)
        );
        HttpHeaders requestHeaders = requestCaptor.getValue().getHeaders();
        assertEquals("Bearer shared-token", requestHeaders.getFirst(HttpHeaders.AUTHORIZATION));

        ArgumentCaptor<Course> courseCaptor = ArgumentCaptor.forClass(Course.class);
        verify(courseRepository).save(courseCaptor.capture());
        assertEquals(2001L, courseCaptor.getValue().getCanvasCourseId());
        assertEquals("CS 506 Software Engineering", courseCaptor.getValue().getCourseName());

        ArgumentCaptor<Assignment> assignmentCaptor = ArgumentCaptor.forClass(Assignment.class);
        verify(assignmentRepository).save(assignmentCaptor.capture());
        assertEquals(9001L, assignmentCaptor.getValue().getCanvasAssignmentId());
        assertEquals("Sprint Demo", assignmentCaptor.getValue().getTitle());
        // Canvas returns 17:00Z (UTC); parseCanvasDateTime converts to America/Chicago
        // (CDT, UTC-5) for display, so the stored LocalDateTime is 12:00 local.
        assertEquals(LocalDateTime.of(2026, 4, 16, 12, 0), assignmentCaptor.getValue().getDueAt());

        ArgumentCaptor<TodoItem> todoCaptor = ArgumentCaptor.forClass(TodoItem.class);
        verify(todoItemRepository).save(todoCaptor.capture());
        assertEquals("canvas_assignment", todoCaptor.getValue().getSourceType());
        assertEquals("Sprint Demo", todoCaptor.getValue().getTitle());
        assertEquals("high", todoCaptor.getValue().getPriority());
        assertTrue(todoCaptor.getValue().isReminderEnabled());
    }

    @Test
    void syncTodoAssignmentsSkipsFetchWhenTokenIsMissing() {
        reminderCanvasSyncService.syncTodoAssignments(buildUser(12L), " ");

        verify(restTemplate, never()).exchange(
                any(String.class),
                any(HttpMethod.class),
                any(HttpEntity.class),
                any(ParameterizedTypeReference.class)
        );
        verify(courseRepository, never()).save(any(Course.class));
        verify(assignmentRepository, never()).save(any(Assignment.class));
        verify(todoItemRepository, never()).save(any(TodoItem.class));
    }

    @Test
    void syncTodoAssignmentsPreservesExistingTodoStatus() {
        AppUser user = buildUser(13L);
        TodoItem existingTodo = new TodoItem();
        existingTodo.setStatus("completed");
        existingTodo.setPriority("medium");
        existingTodo.setReminderEnabled(false);

        ResponseEntity<List<CanvasTodoItem>> response = new ResponseEntity<>(
                buildRemoteTodoItems(),
                new HttpHeaders(),
                org.springframework.http.HttpStatus.OK
        );

        when(restTemplate.exchange(
                eq("https://canvas.wisc.edu/api/v1/users/self/todo?per_page=100"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                any(ParameterizedTypeReference.class)
        )).thenReturn(response);

        when(courseRepository.findByCanvasCourseId(2001L)).thenReturn(Optional.empty());
        when(courseRepository.save(any(Course.class))).thenAnswer(invocation -> {
            Course saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 302L);
            return saved;
        });
        when(assignmentRepository.findByCourseIdAndCanvasAssignmentId(302L, 9001L))
                .thenReturn(Optional.empty());
        when(assignmentRepository.save(any(Assignment.class))).thenAnswer(invocation -> {
            Assignment saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 402L);
            return saved;
        });
        when(todoItemRepository.findByUserIdAndAssignmentId(13L, 402L))
                .thenReturn(Optional.of(existingTodo));

        reminderCanvasSyncService.syncTodoAssignments(user, "shared-token");

        ArgumentCaptor<TodoItem> todoCaptor = ArgumentCaptor.forClass(TodoItem.class);
        verify(todoItemRepository).save(todoCaptor.capture());
        assertEquals("completed", todoCaptor.getValue().getStatus());
        assertEquals("medium", todoCaptor.getValue().getPriority());
        assertEquals(false, todoCaptor.getValue().isReminderEnabled());
    }

    private AppUser buildUser(Long id) {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        user.setCanvasId(id + 1000);
        user.setFullName("Reminder User");
        user.setEmail("student@example.com");
        return user;
    }

    private List<CanvasTodoItem> buildRemoteTodoItems() {
        return List.of(
                new CanvasTodoItem(
                        100L,
                        "assignment",
                        2001L,
                        "CS 506 Software Engineering",
                        new CanvasTodoItem.CanvasAssignment(
                                9001L,
                                "Sprint Demo",
                                "Prepare the reminder demo.",
                                2001L,
                                "2026-04-16T17:00:00Z",
                                "https://canvas.wisc.edu/courses/2001/assignments/9001"
                        )
                )
        );
    }
}
