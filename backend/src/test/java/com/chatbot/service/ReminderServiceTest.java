package com.chatbot.service;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.Course;
import com.chatbot.entity.ReminderDelivery;
import com.chatbot.entity.ReminderRule;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.ReminderDeliveryRepository;
import com.chatbot.repository.ReminderRuleRepository;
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * This test class checks the main reminder service behavior.
 *
 * It focuses on scheduling reminder entries, reading popup reminders,
 * and dismissing a popup reminder.
 */
@ExtendWith(MockitoExtension.class)
class ReminderServiceTest {

    @Mock
    private TodoItemRepository todoItemRepository;

    @Mock
    private ReminderRuleRepository reminderRuleRepository;

    @Mock
    private ReminderDeliveryRepository reminderDeliveryRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private ReminderCanvasSyncService reminderCanvasSyncService;

    private ReminderService reminderService;

    @BeforeEach
    void setUp() {
        // Build the service with mocked dependencies so we can test only the service logic.
        reminderService = new ReminderService(
                todoItemRepository,
                reminderRuleRepository,
                reminderDeliveryRepository,
                currentUserService,
                reminderCanvasSyncService
        );
    }

    /**
     * Checks that the service creates one reminder entry
     * when a due todo and one enabled rule are given.
     */
    @Test
    void scheduleReminderDeliveriesCreatesMissingDelivery() {
        AppUser user = buildUser(11L, "student@example.com");
        TodoItem todoItem = buildTodo(21L, user, LocalDateTime.of(2026, 3, 16, 17, 0), true);
        ReminderRule rule = buildRule(31L, user, "in_app_popup", 30);

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));
        when(reminderRuleRepository.findByUserIdAndChannel(11L, "in_app_popup"))
                .thenReturn(Optional.of(rule));
        when(reminderRuleRepository.findByUserIdAndEnabledTrue(11L)).thenReturn(List.of(rule));
        when(reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(31L, 21L))
                .thenReturn(Optional.empty());
        when(reminderDeliveryRepository.save(any(ReminderDelivery.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        reminderService.scheduleReminderDeliveries();

        ArgumentCaptor<ReminderDelivery> deliveryCaptor =
                ArgumentCaptor.forClass(ReminderDelivery.class);
        verify(reminderDeliveryRepository).save(deliveryCaptor.capture());

        ReminderDelivery savedDelivery = deliveryCaptor.getValue();
        assertEquals(rule, savedDelivery.getReminderRule());
        assertEquals(todoItem, savedDelivery.getTodoItem());
        assertEquals(LocalDateTime.of(2026, 3, 16, 16, 30), savedDelivery.getScheduledFor());
        assertEquals("pending", savedDelivery.getStatus());
        assertNull(savedDelivery.getSentAt());
    }

    /**
     * Checks that the service does not create the same reminder entry twice.
     */
    @Test
    void scheduleReminderDeliveriesDoesNotCreateDuplicateDelivery() {
        AppUser user = buildUser(12L, "student@example.com");
        TodoItem todoItem = buildTodo(22L, user, LocalDateTime.of(2026, 3, 16, 17, 0), true);
        ReminderRule rule = buildRule(32L, user, "in_app_popup", 15);
        ReminderDelivery existingDelivery = new ReminderDelivery();

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));
        when(reminderRuleRepository.findByUserIdAndChannel(12L, "in_app_popup"))
                .thenReturn(Optional.of(rule));
        when(reminderRuleRepository.findByUserIdAndEnabledTrue(12L)).thenReturn(List.of(rule));
        when(reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(32L, 22L))
                .thenReturn(Optional.of(existingDelivery));

        reminderService.scheduleReminderDeliveries();

        verify(reminderDeliveryRepository, never()).save(any(ReminderDelivery.class));
    }

    /**
     * Checks that a todo with reminders turned off is skipped.
     */
    @Test
    void scheduleReminderDeliveriesSkipsReminderDisabledTodo() {
        AppUser user = buildUser(13L, "student@example.com");
        TodoItem todoItem = buildTodo(23L, user, LocalDateTime.of(2026, 3, 16, 17, 0), false);

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));

        reminderService.scheduleReminderDeliveries();

        verify(reminderRuleRepository, never()).findByUserIdAndEnabledTrue(anyLong());
        verify(reminderDeliveryRepository, never()).save(any(ReminderDelivery.class));
    }

    /**
     * Checks that popup reading schedules first
     * and then returns the current user's popup reminders.
     */
    @Test
    void getActivePopupRemindersSchedulesBeforeReadAndMapsResponse() {
        AppUser user = buildUser(14L, "student@example.com");
        Course firstCourse = new Course();
        firstCourse.setCourseName("CS 506");
        Course secondCourse = new Course();
        secondCourse.setCourseName("STAT 240");

        TodoItem firstTodo = buildTodo(24L, user, LocalDateTime.of(2026, 3, 16, 17, 0), true);
        firstTodo.setTitle("Finish report");
        firstTodo.setCourse(firstCourse);

        TodoItem secondTodo = buildTodo(25L, user, LocalDateTime.of(2026, 3, 16, 18, 0), true);
        secondTodo.setTitle("Study notes");
        secondTodo.setCourse(secondCourse);

        ReminderRule rule = buildRule(34L, user, "in_app_popup", 20);
        ReminderDelivery firstPopupDelivery = new ReminderDelivery();
        ReflectionTestUtils.setField(firstPopupDelivery, "id", 44L);
        firstPopupDelivery.setReminderRule(rule);
        firstPopupDelivery.setTodoItem(firstTodo);
        firstPopupDelivery.setScheduledFor(LocalDateTime.of(2026, 3, 16, 16, 40));
        firstPopupDelivery.setStatus("pending");

        ReminderDelivery secondPopupDelivery = new ReminderDelivery();
        ReflectionTestUtils.setField(secondPopupDelivery, "id", 45L);
        secondPopupDelivery.setReminderRule(rule);
        secondPopupDelivery.setTodoItem(secondTodo);
        secondPopupDelivery.setScheduledFor(LocalDateTime.of(2026, 3, 16, 17, 40));
        secondPopupDelivery.setStatus("pending");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of());
        when(reminderRuleRepository.findByUserIdAndChannel(14L, "in_app_popup"))
                .thenReturn(Optional.of(rule));
        when(reminderDeliveryRepository
                .findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
                        eq(14L), eq("in_app_popup"), any(LocalDateTime.class)))
                .thenReturn(List.of(firstPopupDelivery, secondPopupDelivery));

        List<ReminderResponse> responses = reminderService.getActivePopupReminders("shared-token");

        verify(reminderCanvasSyncService).syncTodoAssignments(user, "shared-token");
        verify(todoItemRepository).findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed");
        verify(reminderDeliveryRepository)
                .findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
                        eq(14L), eq("in_app_popup"), any(LocalDateTime.class));

        assertEquals(2, responses.size());

        ReminderResponse firstResponse = responses.get(0);
        assertEquals(44L, firstResponse.deliveryId());
        assertEquals("in_app_popup", firstResponse.channel());
        assertEquals("2026-03-16T16:40", firstResponse.scheduledFor());
        assertEquals(24L, firstResponse.todoId());
        assertEquals("Finish report", firstResponse.todoTitle());
        assertEquals("2026-03-16T17:00", firstResponse.dueAt());
        assertEquals("CS 506", firstResponse.courseName());
        assertEquals("pending", firstResponse.status());

        ReminderResponse secondResponse = responses.get(1);
        assertEquals(45L, secondResponse.deliveryId());
        assertEquals("2026-03-16T17:40", secondResponse.scheduledFor());
        assertEquals(25L, secondResponse.todoId());
        assertEquals("Study notes", secondResponse.todoTitle());
        assertEquals("2026-03-16T18:00", secondResponse.dueAt());
        assertEquals("STAT 240", secondResponse.courseName());
    }

    /**
     * Checks that dismiss updates one active popup reminder
     * to handled and sets the handled time.
     */
    @Test
    void dismissPopupReminderMarksDeliveryAsDismissed() {
        AppUser user = buildUser(15L, "student@example.com");
        ReminderDelivery delivery = buildDelivery(
                46L,
                buildRule(35L, user, "in_app_popup", 20),
                buildTodo(26L, user, LocalDateTime.of(2026, 3, 16, 19, 0), true),
                LocalDateTime.of(2026, 3, 16, 18, 40),
                "pending"
        );

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderDeliveryRepository.findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                46L, 15L, "in_app_popup"
        )).thenReturn(Optional.of(delivery));
        when(reminderDeliveryRepository.save(any(ReminderDelivery.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ReminderResponse response = reminderService.dismissPopupReminder(46L);

        ArgumentCaptor<ReminderDelivery> deliveryCaptor =
                ArgumentCaptor.forClass(ReminderDelivery.class);
        verify(reminderDeliveryRepository).save(deliveryCaptor.capture());

        ReminderDelivery savedDelivery = deliveryCaptor.getValue();
        assertEquals("dismissed", savedDelivery.getStatus());
        assertNotNull(savedDelivery.getSentAt());
        assertEquals(46L, response.deliveryId());
        assertEquals("dismissed", response.status());
    }

    /**
     * Checks that dismiss fails when the reminder belongs to another user.
     */
    @Test
    void dismissPopupReminderRejectsOtherUsersReminder() {
        AppUser user = buildUser(16L, "student@example.com");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderDeliveryRepository.findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                47L, 16L, "in_app_popup"
        )).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> reminderService.dismissPopupReminder(47L)
        );

        assertEquals("Active popup reminder not found", exception.getMessage());
        verify(reminderDeliveryRepository, never()).save(any(ReminderDelivery.class));
    }

    /**
     * Checks that dismiss fails when the reminder is not a popup reminder.
     */
    @Test
    void dismissPopupReminderRejectsNonPopupReminder() {
        AppUser user = buildUser(17L, "student@example.com");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderDeliveryRepository.findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                48L, 17L, "in_app_popup"
        )).thenReturn(Optional.empty());

        assertThrows(
                IllegalArgumentException.class,
                () -> reminderService.dismissPopupReminder(48L)
        );
        verify(reminderDeliveryRepository, never()).save(any(ReminderDelivery.class));
    }

    /**
     * Checks that dismiss fails when the reminder was already handled before.
     */
    @Test
    void dismissPopupReminderRejectsHandledReminder() {
        AppUser user = buildUser(18L, "student@example.com");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(reminderDeliveryRepository.findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                49L, 18L, "in_app_popup"
        )).thenReturn(Optional.empty());

        assertThrows(
                IllegalArgumentException.class,
                () -> reminderService.dismissPopupReminder(49L)
        );
        verify(reminderDeliveryRepository, never()).save(any(ReminderDelivery.class));
    }

    /**
     * Checks that the service creates a default popup rule when one does not exist yet.
     */
    @Test
    void scheduleReminderDeliveriesCreatesDefaultPopupRuleWhenMissing() {
        AppUser user = buildUser(19L, "student@example.com");
        TodoItem todoItem = buildTodo(29L, user, LocalDateTime.of(2026, 4, 20, 12, 0), true);
        ReminderRule defaultRule = buildRule(39L, user, "in_app_popup", 30);

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));
        when(reminderRuleRepository.findByUserIdAndChannel(19L, "in_app_popup"))
                .thenReturn(Optional.empty());
        when(reminderRuleRepository.save(any(ReminderRule.class)))
                .thenReturn(defaultRule);
        when(reminderRuleRepository.findByUserIdAndEnabledTrue(19L))
                .thenReturn(List.of(defaultRule));
        when(reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(39L, 29L))
                .thenReturn(Optional.empty());
        when(reminderDeliveryRepository.save(any(ReminderDelivery.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        reminderService.scheduleReminderDeliveries();

        ArgumentCaptor<ReminderRule> ruleCaptor = ArgumentCaptor.forClass(ReminderRule.class);
        verify(reminderRuleRepository).save(ruleCaptor.capture());
        assertEquals("in_app_popup", ruleCaptor.getValue().getChannel());
        assertEquals(30, ruleCaptor.getValue().getOffsetMinutes());
        assertTrue(ruleCaptor.getValue().isEnabled());
    }

    /**
     * Checks that the demo-time "Immediately" option schedules a new reminder
     * delivery for the current time instead of relative to the due date.
     */
    @Test
    void scheduleReminderDeliveriesUsesCurrentTimeForImmediateRule() {
        AppUser user = buildUser(20L, "student@example.com");
        TodoItem todoItem = buildTodo(30L, user, LocalDateTime.of(2026, 4, 22, 17, 0), true);
        ReminderRule immediateRule = buildRule(40L, user, "in_app_popup", -1);

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));
        when(reminderRuleRepository.findByUserIdAndChannel(20L, "in_app_popup"))
                .thenReturn(Optional.of(immediateRule));
        when(reminderRuleRepository.findByUserIdAndEnabledTrue(20L))
                .thenReturn(List.of(immediateRule));
        when(reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(40L, 30L))
                .thenReturn(Optional.empty());
        when(reminderDeliveryRepository.save(any(ReminderDelivery.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        LocalDateTime beforeSchedule = LocalDateTime.now();
        reminderService.scheduleReminderDeliveries();
        LocalDateTime afterSchedule = LocalDateTime.now();

        ArgumentCaptor<ReminderDelivery> deliveryCaptor = ArgumentCaptor.forClass(ReminderDelivery.class);
        verify(reminderDeliveryRepository).save(deliveryCaptor.capture());
        assertTrue(!deliveryCaptor.getValue().getScheduledFor().isBefore(beforeSchedule));
        assertTrue(!deliveryCaptor.getValue().getScheduledFor().isAfter(afterSchedule));
    }

    /**
     * Checks that an existing unsent delivery is moved to "now" when the user
     * changes the reminder interval to the demo-time "Immediately" option.
     */
    @Test
    void scheduleReminderDeliveriesReschedulesExistingPendingDeliveryForImmediateRule() {
        AppUser user = buildUser(21L, "student@example.com");
        TodoItem todoItem = buildTodo(31L, user, LocalDateTime.of(2026, 4, 22, 17, 0), true);
        ReminderRule immediateRule = buildRule(41L, user, "in_app_popup", -1);
        ReminderDelivery existingDelivery = buildDelivery(
                51L,
                immediateRule,
                todoItem,
                LocalDateTime.of(2026, 4, 22, 16, 45),
                "pending"
        );

        when(todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed"))
                .thenReturn(List.of(todoItem));
        when(reminderRuleRepository.findByUserIdAndChannel(21L, "in_app_popup"))
                .thenReturn(Optional.of(immediateRule));
        when(reminderRuleRepository.findByUserIdAndEnabledTrue(21L))
                .thenReturn(List.of(immediateRule));
        when(reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(41L, 31L))
                .thenReturn(Optional.of(existingDelivery));
        when(reminderDeliveryRepository.save(any(ReminderDelivery.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        LocalDateTime beforeSchedule = LocalDateTime.now();
        reminderService.scheduleReminderDeliveries();
        LocalDateTime afterSchedule = LocalDateTime.now();

        ArgumentCaptor<ReminderDelivery> deliveryCaptor = ArgumentCaptor.forClass(ReminderDelivery.class);
        verify(reminderDeliveryRepository).save(deliveryCaptor.capture());
        assertTrue(!deliveryCaptor.getValue().getScheduledFor().isBefore(beforeSchedule));
        assertTrue(!deliveryCaptor.getValue().getScheduledFor().isAfter(afterSchedule));
    }

    private AppUser buildUser(Long id, String email) {
        // Helper method for creating a simple test user.
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        user.setCanvasId(id + 1000);
        user.setFullName("Test User");
        user.setEmail(email);
        return user;
    }

    private TodoItem buildTodo(
            Long id,
            AppUser user,
            LocalDateTime dueAt,
            boolean reminderEnabled
    ) {
        // Helper method for creating a todo with the fields used in reminder tests.
        TodoItem todoItem = new TodoItem();
        ReflectionTestUtils.setField(todoItem, "id", id);
        todoItem.setUser(user);
        todoItem.setSourceType("custom");
        todoItem.setTitle("Todo title");
        todoItem.setStatus("pending");
        todoItem.setPriority("medium");
        todoItem.setDueAt(dueAt);
        todoItem.setReminderEnabled(reminderEnabled);
        return todoItem;
    }

    private ReminderRule buildRule(Long id, AppUser user, String channel, int offsetMinutes) {
        // Helper method for creating a reminder rule for one user.
        ReminderRule rule = new ReminderRule();
        ReflectionTestUtils.setField(rule, "id", id);
        rule.setUser(user);
        rule.setChannel(channel);
        rule.setOffsetMinutes(offsetMinutes);
        rule.setEnabled(true);
        return rule;
    }

    private ReminderDelivery buildDelivery(
            Long id,
            ReminderRule rule,
            TodoItem todoItem,
            LocalDateTime scheduledFor,
            String status
    ) {
        // Helper method for creating a reminder delivery entry used by dismiss tests.
        ReminderDelivery delivery = new ReminderDelivery();
        ReflectionTestUtils.setField(delivery, "id", id);
        delivery.setReminderRule(rule);
        delivery.setTodoItem(todoItem);
        delivery.setScheduledFor(scheduledFor);
        delivery.setStatus(status);
        return delivery;
    }
}
