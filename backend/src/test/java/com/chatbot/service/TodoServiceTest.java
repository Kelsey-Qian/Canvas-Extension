package com.chatbot.service;

import com.chatbot.dto.CanvasTaskStatusRequest;
import com.chatbot.dto.TodoRequest;
import com.chatbot.dto.TodoResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.Course;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.CourseRepository;
import com.chatbot.repository.TodoItemRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for TodoService covering todo retrieval, creation, completion, and response mapping.
 */
@ExtendWith(MockitoExtension.class)
class TodoServiceTest {

    @Mock
    private TodoItemRepository todoItemRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CurrentUserService currentUserService;

    private TodoService todoService;

    @BeforeEach
    void setUp() {
        todoService = new TodoService(todoItemRepository, courseRepository, currentUserService);
    }

    /**
     * Checks that getTodos returns the todo list for the current user ordered by due date.
     */
    @Test
    void getTodosReturnsTodoListForCurrentUser() {
        AppUser user = buildUser(1L, "student@example.com");
        TodoItem firstTodo = buildTodo(11L, user, "CS 506 project", LocalDateTime.of(2026, 4, 10, 12, 0));
        TodoItem secondTodo = buildTodo(12L, user, "STAT 240 quiz", LocalDateTime.of(2026, 4, 15, 9, 0));

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByUserIdOrderByDueAtAscCreatedAtAsc(1L))
                .thenReturn(List.of(firstTodo, secondTodo));

        List<TodoResponse> responses = todoService.getTodos();

        assertEquals(2, responses.size());
        assertEquals(11L, responses.get(0).id());
        assertEquals("CS 506 project", responses.get(0).title());
        assertEquals(12L, responses.get(1).id());
        assertEquals("STAT 240 quiz", responses.get(1).title());
    }

    /**
     * Checks that getTodos returns an empty list when the user has no todos.
     */
    @Test
    void getTodosReturnsEmptyListWhenUserHasNoTodos() {
        AppUser user = buildUser(2L, "student@example.com");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByUserIdOrderByDueAtAscCreatedAtAsc(2L)).thenReturn(List.of());

        List<TodoResponse> responses = todoService.getTodos();

        assertEquals(0, responses.size());
    }

    /**
     * Checks that createTodo sets priority to "medium" when priority is null.
     */
    @Test
    void createTodoSetsDefaultPriorityWhenPriorityIsNull() {
        AppUser user = buildUser(3L, "student@example.com");
        TodoRequest request = new TodoRequest("Do homework", null, null, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("medium", captor.getValue().getPriority());
    }

    /**
     * Checks that createTodo sets priority to "medium" when priority is blank.
     */
    @Test
    void createTodoSetsDefaultPriorityWhenPriorityIsBlank() {
        AppUser user = buildUser(4L, "student@example.com");
        TodoRequest request = new TodoRequest("Do homework", null, null, null, "   ", null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("medium", captor.getValue().getPriority());
    }

    /**
     * Checks that createTodo sets status to "pending" and sourceType to "custom".
     */
    @Test
    void createTodoSetsPendingStatusAndCustomSourceType() {
        AppUser user = buildUser(5L, "student@example.com");
        TodoRequest request = new TodoRequest("Read chapter", null, null, null, "high", null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("pending", captor.getValue().getStatus());
        assertEquals("custom", captor.getValue().getSourceType());
    }

    /**
     * Checks that createTodo links the todo to a course when courseId is provided.
     */
    @Test
    void createTodoLinksToCourseWhenCourseIdIsProvided() {
        AppUser user = buildUser(6L, "student@example.com");
        Course course = buildCourse(51L, "CS 506");
        TodoRequest request = new TodoRequest("Lab report", null, 51L, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(courseRepository.findById(51L)).thenReturn(Optional.of(course));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals(course, captor.getValue().getCourse());
    }

    /**
     * Checks that createTodo throws IllegalArgumentException when courseId does not exist.
     */
    @Test
    void createTodoThrowsWhenCourseIdDoesNotExist() {
        AppUser user = buildUser(7L, "student@example.com");
        TodoRequest request = new TodoRequest("Lab report", null, 99L, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(courseRepository.findById(99L)).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.createTodo(request)
        );

        assertEquals("Course not found", exception.getMessage());
    }

    /**
     * Checks that createTodo correctly parses a valid ISO-8601 dueAt string.
     */
    @Test
    void createTodoParsesValidDueAtString() {
        AppUser user = buildUser(8L, "student@example.com");
        TodoRequest request = new TodoRequest("Submit project", null, null, null, null, "2026-05-01T23:59", false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals(LocalDateTime.of(2026, 5, 1, 23, 59), captor.getValue().getDueAt());
    }

    /**
     * Checks that createTodo throws IllegalArgumentException for a malformed dueAt string.
     */
    @Test
    void createTodoThrowsForMalformedDueAtString() {
        AppUser user = buildUser(9L, "student@example.com");
        TodoRequest request = new TodoRequest("Submit project", null, null, null, null, "not-a-date", false);

        when(currentUserService.getDefaultUser()).thenReturn(user);

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.createTodo(request)
        );

        assertEquals("Invalid dueAt format. Use ISO-8601 date time.", exception.getMessage());
    }

    /**
     * Checks that createTodo sets dueAt to null when dueAt is null.
     */
    @Test
    void createTodoSetsDueAtToNullWhenDueAtIsNull() {
        AppUser user = buildUser(10L, "student@example.com");
        TodoRequest request = new TodoRequest("No deadline", null, null, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertNull(captor.getValue().getDueAt());
    }

    /**
     * Checks that createTodo sets dueAt to null when dueAt is blank.
     */
    @Test
    void createTodoSetsDueAtToNullWhenDueAtIsBlank() {
        AppUser user = buildUser(20L, "student@example.com");
        TodoRequest request = new TodoRequest("No deadline", null, null, null, null, "  ", false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertNull(captor.getValue().getDueAt());
    }

    /**
     * Checks that createTodo creates or reuses a synthetic course row when only courseName is provided.
     */
    @Test
    void createTodoResolvesManualCourseNameToSyntheticCourse() {
        AppUser user = buildUser(24L, "student@example.com");
        TodoRequest request = new TodoRequest("Review lecture", null, null, "CS 506", null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(courseRepository.findByCanvasCourseId(anyLong())).thenReturn(Optional.empty());
        when(courseRepository.save(any(Course.class))).thenAnswer(invocation -> {
            Course savedCourse = invocation.getArgument(0);
            ReflectionTestUtils.setField(savedCourse, "id", 91L);
            return savedCourse;
        });
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ArgumentCaptor<TodoItem> todoCaptor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(todoCaptor.capture());

        Course linkedCourse = todoCaptor.getValue().getCourse();
        assertNotNull(linkedCourse);
        assertEquals("CS 506", linkedCourse.getCourseName());
        assertEquals("CS 506", linkedCourse.getCourseCode());
        assertTrue(linkedCourse.getCanvasCourseId() < 0);
    }

    /**
     * Checks that createTodo accepts ISO-8601 values with timezone offsets.
     */
    @Test
    void createTodoParsesOffsetDueAtString() {
        AppUser user = buildUser(25L, "student@example.com");
        TodoRequest request = new TodoRequest(
                "Submit project",
                null,
                null,
                null,
                null,
                "2026-05-01T23:59:00-05:00",
                false
        );

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.createTodo(request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals(LocalDateTime.of(2026, 5, 1, 23, 59), captor.getValue().getDueAt());
    }

    /**
     * Checks that updateTodo updates editable fields for custom tasks.
     */
    @Test
    void updateTodoUpdatesEditableFieldsForCustomTask() {
        AppUser user = buildUser(21L, "student@example.com");
        TodoItem todoItem = buildTodo(81L, user, "Original title", LocalDateTime.of(2026, 5, 2, 10, 0));
        todoItem.setDetails("Old details");
        TodoRequest request = new TodoRequest(
                "Updated title",
                "Updated details",
                null,
                "CS 506",
                "high",
                "2026-05-03T11:15",
                true
        );

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(81L, 21L)).thenReturn(Optional.of(todoItem));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.updateTodo(81L, request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("Updated title", captor.getValue().getTitle());
        assertEquals("Updated details", captor.getValue().getDetails());
        assertEquals(LocalDateTime.of(2026, 5, 3, 11, 15), captor.getValue().getDueAt());
    }

    /**
     * Checks that updateTodo rejects non-custom tasks.
     */
    @Test
    void updateTodoThrowsWhenTaskIsNotCustom() {
        AppUser user = buildUser(22L, "student@example.com");
        TodoItem todoItem = buildTodo(82L, user, "Canvas task", LocalDateTime.of(2026, 5, 2, 10, 0));
        todoItem.setSourceType("canvas_external");
        TodoRequest request = new TodoRequest("Updated", null, null, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(82L, 22L)).thenReturn(Optional.of(todoItem));

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.updateTodo(82L, request)
        );

        assertEquals("Only custom todos can be edited", exception.getMessage());
    }

    /**
     * Checks that updateTodo allows legacy tasks with null sourceType and normalizes them to custom.
     */
    @Test
    void updateTodoAllowsLegacyNullSourceType() {
        AppUser user = buildUser(23L, "student@example.com");
        TodoItem todoItem = buildTodo(83L, user, "Legacy task", LocalDateTime.of(2026, 5, 2, 10, 0));
        todoItem.setSourceType(null);
        TodoRequest request = new TodoRequest("Legacy updated", null, null, null, null, null, false);

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(83L, 23L)).thenReturn(Optional.of(todoItem));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.updateTodo(83L, request);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("custom", captor.getValue().getSourceType());
        assertEquals("Legacy updated", captor.getValue().getTitle());
    }

    /**
     * Checks that markComplete sets status to "completed" and records completedAt timestamp.
     */
    @Test
    void markCompleteSetsStatusAndCompletedAt() {
        AppUser user = buildUser(30L, "student@example.com");
        TodoItem todoItem = buildTodo(61L, user, "Finish assignment", LocalDateTime.of(2026, 4, 20, 17, 0));

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(61L, 30L)).thenReturn(Optional.of(todoItem));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.markComplete(61L);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("completed", captor.getValue().getStatus());
        assertNotNull(captor.getValue().getCompletedAt());
    }

    /**
     * Checks that markComplete throws IllegalArgumentException when todoId does not exist.
     */
    @Test
    void markCompleteThrowsWhenTodoIdDoesNotExist() {
        AppUser user = buildUser(31L, "student@example.com");
        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(999L, 31L)).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.markComplete(999L)
        );

        assertEquals("Todo not found", exception.getMessage());
    }

    /**
     * Checks that markIncomplete sets status to "pending" and clears completedAt.
     */
    @Test
    void markIncompleteSetsStatusAndClearsCompletedAt() {
        AppUser user = buildUser(32L, "student@example.com");
        TodoItem todoItem = buildTodo(62L, user, "Finish assignment", LocalDateTime.of(2026, 4, 20, 17, 0));
        todoItem.setStatus("completed");
        todoItem.setCompletedAt(LocalDateTime.of(2026, 4, 20, 18, 0));

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(62L, 32L)).thenReturn(Optional.of(todoItem));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(inv -> inv.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.markIncomplete(62L);
        verify(todoItemRepository).save(captor.capture());

        assertEquals("pending", captor.getValue().getStatus());
        assertNull(captor.getValue().getCompletedAt());
    }

    /**
     * Checks that markIncomplete throws IllegalArgumentException when todoId does not exist.
     */
    @Test
    void markIncompleteThrowsWhenTodoIdDoesNotExist() {
        AppUser user = buildUser(33L, "student@example.com");
        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(1000L, 33L)).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.markIncomplete(1000L)
        );

        assertEquals("Todo not found", exception.getMessage());
    }

    /**
     * Checks that Canvas task completion creates a Canvas-backed todo when one does not exist yet.
     */
    @Test
    void upsertCanvasTaskStatusCreatesCanvasBackedTodoWhenMissing() {
        AppUser user = buildUser(34L, "student@example.com");
        CanvasTaskStatusRequest request = new CanvasTaskStatusRequest(
                "Week 5 discussion",
                "CS 506",
                "2026-05-03T09:00:00Z",
                "https://canvas.wisc.edu/courses/500438/discussion_topics/17",
                true
        );

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByUserIdAndSourceTypeAndDetails(
                34L,
                "canvas_external",
                "https://canvas.wisc.edu/courses/500438/discussion_topics/17"
        )).thenReturn(Optional.empty());
        when(courseRepository.findByCanvasCourseId(anyLong())).thenReturn(Optional.empty());
        when(courseRepository.save(any(Course.class))).thenAnswer(invocation -> {
            Course savedCourse = invocation.getArgument(0);
            ReflectionTestUtils.setField(savedCourse, "id", 81L);
            return savedCourse;
        });
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.upsertCanvasTaskStatus(request);
        verify(todoItemRepository).save(captor.capture());

        TodoItem savedTodo = captor.getValue();
        assertEquals("canvas_external", savedTodo.getSourceType());
        assertEquals("Week 5 discussion", savedTodo.getTitle());
        assertEquals("https://canvas.wisc.edu/courses/500438/discussion_topics/17", savedTodo.getDetails());
        assertEquals("completed", savedTodo.getStatus());
        assertNotNull(savedTodo.getCompletedAt());
        assertFalse(savedTodo.isReminderEnabled());
        assertEquals("CS 506", savedTodo.getCourse().getCourseName());
        assertEquals(LocalDateTime.of(2026, 5, 3, 9, 0), savedTodo.getDueAt());
    }

    /**
     * Checks that Canvas task completion updates an existing Canvas-backed todo in place.
     */
    @Test
    void upsertCanvasTaskStatusUpdatesExistingCanvasTodo() {
        AppUser user = buildUser(35L, "student@example.com");
        TodoItem existingTodo = buildTodo(
                91L,
                user,
                "Existing Canvas task",
                LocalDateTime.of(2026, 5, 3, 9, 0)
        );
        existingTodo.setSourceType("canvas_external");
        existingTodo.setDetails("https://canvas.wisc.edu/courses/500438/assignments/11");
        existingTodo.setCompletedAt(LocalDateTime.of(2026, 5, 2, 8, 0));

        CanvasTaskStatusRequest request = new CanvasTaskStatusRequest(
                "   ",
                null,
                null,
                "https://canvas.wisc.edu/courses/500438/assignments/11",
                false
        );

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByUserIdAndSourceTypeAndDetails(
                35L,
                "canvas_external",
                "https://canvas.wisc.edu/courses/500438/assignments/11"
        )).thenReturn(Optional.of(existingTodo));
        when(todoItemRepository.save(any(TodoItem.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ArgumentCaptor<TodoItem> captor = ArgumentCaptor.forClass(TodoItem.class);
        todoService.upsertCanvasTaskStatus(request);
        verify(todoItemRepository).save(captor.capture());

        TodoItem savedTodo = captor.getValue();
        assertEquals("canvas_external", savedTodo.getSourceType());
        assertEquals("Untitled", savedTodo.getTitle());
        assertEquals("pending", savedTodo.getStatus());
        assertNull(savedTodo.getCompletedAt());
        assertNull(savedTodo.getDueAt());
    }

    /**
     * Checks that Canvas task completion rejects blank task URLs.
     */
    @Test
    void upsertCanvasTaskStatusRejectsBlankUrl() {
        CanvasTaskStatusRequest request = new CanvasTaskStatusRequest(
                "Week 5 discussion",
                "CS 506",
                null,
                "   ",
                true
        );

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> todoService.upsertCanvasTaskStatus(request)
        );

        assertEquals("Canvas task URL is required", exception.getMessage());
    }

    /**
     * Checks that deleteTodo removes the current user's todo entry.
     */
    @Test
    void deleteTodoDeletesScopedTodo() {
        AppUser user = buildUser(36L, "student@example.com");
        TodoItem todoItem = buildTodo(72L, user, "Remove me", LocalDateTime.of(2026, 5, 5, 12, 0));

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByIdAndUserId(72L, 36L)).thenReturn(Optional.of(todoItem));

        todoService.deleteTodo(72L);

        verify(todoItemRepository).delete(todoItem);
    }

    /**
     * Checks that purgeExpiredTodos delegates the cleanup to the repository.
     */
    @Test
    void purgeExpiredTodosDeletesExpiredRows() {
        when(todoItemRepository.deleteByDueAtBefore(any(LocalDateTime.class))).thenReturn(3L);

        todoService.purgeExpiredTodos();

        verify(todoItemRepository).deleteByDueAtBefore(any(LocalDateTime.class));
    }

    /**
     * Checks that toResponse correctly maps all fields including null dueAt, null course, and null assignment.
     */
    @Test
    void toResponseMapsAllFieldsCorrectly() {
        AppUser user = buildUser(40L, "student@example.com");
        TodoItem todoItem = buildTodo(71L, user, "Review notes", null);
        ReflectionTestUtils.setField(todoItem, "id", 71L);

        TodoResponse response = todoService.toResponse(todoItem);

        assertEquals(71L, response.id());
        assertEquals("Review notes", response.title());
        assertNull(response.details());
        assertEquals("custom", response.sourceType());
        assertEquals("pending", response.status());
        assertEquals("medium", response.priority());
        assertNull(response.dueAt());
        assertNull(response.courseId());
        assertNull(response.courseName());
        assertNull(response.assignmentId());
    }

    private AppUser buildUser(Long id, String email) {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        user.setCanvasId(id + 1000);
        user.setFullName("Test User");
        user.setEmail(email);
        return user;
    }

    private TodoItem buildTodo(Long id, AppUser user, String title, LocalDateTime dueAt) {
        TodoItem todoItem = new TodoItem();
        ReflectionTestUtils.setField(todoItem, "id", id);
        todoItem.setUser(user);
        todoItem.setSourceType("custom");
        todoItem.setTitle(title);
        todoItem.setStatus("pending");
        todoItem.setPriority("medium");
        todoItem.setDueAt(dueAt);
        todoItem.setReminderEnabled(false);
        return todoItem;
    }

    private Course buildCourse(Long id, String name) {
        Course course = new Course();
        ReflectionTestUtils.setField(course, "id", id);
        course.setCourseName(name);
        return course;
    }
}
