package com.chatbot.service;

import com.chatbot.dto.ReminderResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ReminderDelivery;
import com.chatbot.entity.ReminderRule;
import com.chatbot.entity.TodoItem;
import com.chatbot.repository.ReminderDeliveryRepository;
import com.chatbot.repository.ReminderRuleRepository;
import com.chatbot.repository.TodoItemRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Handles reminder delivery scheduling, active popup retrieval,
 * email dispatch, and popup dismissal.
 */
@Service
public class ReminderService {

    private final TodoItemRepository todoItemRepository;
    private final ReminderRuleRepository reminderRuleRepository;
    private final ReminderDeliveryRepository reminderDeliveryRepository;
    private final CurrentUserService currentUserService;
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean mailEnabled;

    public ReminderService(
            TodoItemRepository todoItemRepository,
            ReminderRuleRepository reminderRuleRepository,
            ReminderDeliveryRepository reminderDeliveryRepository,
            CurrentUserService currentUserService,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${app.mail.enabled:false}") boolean mailEnabled
    ) {
        this.todoItemRepository = todoItemRepository;
        this.reminderRuleRepository = reminderRuleRepository;
        this.reminderDeliveryRepository = reminderDeliveryRepository;
        this.currentUserService = currentUserService;
        this.mailSenderProvider = mailSenderProvider;
        this.mailEnabled = mailEnabled;
    }

    /**
     * Returns popup reminders that are due for the current user.
     *
     * Before reading the popup list, this method makes sure
     * missing reminder delivery entries are created first.
     *
     * @return active reminder payloads ready for display
     */
    @Transactional
    public List<ReminderResponse> getActivePopupReminders() {
        AppUser user = currentUserService.getDefaultUser();
        // Make sure the reminder entries exist before reading the popup list.
        scheduleReminderDeliveries();
        return reminderDeliveryRepository
                .findByReminderRuleUserIdAndReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
                        user.getId(),
                        "in_app_popup",
                        LocalDateTime.now()
                )
                .stream()
                .map(this::toResponse)
                .toList();
    }

    /**
     * Marks one popup reminder as dismissed for the current user.
     *
     * @param deliveryId reminder entry to mark as handled
     * @return the updated reminder after it is hidden
     */
    @Transactional
    public ReminderResponse dismissPopupReminder(Long deliveryId) {
        AppUser user = currentUserService.getDefaultUser();
        ReminderDelivery delivery = reminderDeliveryRepository
                .findByIdAndReminderRuleUserIdAndReminderRuleChannelAndSentAtIsNull(
                        deliveryId,
                        user.getId(),
                        "in_app_popup"
                )
                .orElseThrow(() -> new IllegalArgumentException("Active popup reminder not found"));

        delivery.setStatus("dismissed");
        delivery.setSentAt(LocalDateTime.now());
        return toResponse(reminderDeliveryRepository.save(delivery));
    }

    /**
     * Creates reminder delivery records for incomplete todos that have due
     * dates and enabled reminder rules.
     */
    @Scheduled(fixedDelayString = "${app.reminders.poll-ms:60000}")
    @Transactional
    public void scheduleReminderDeliveries() {
        List<TodoItem> todoItems = todoItemRepository.findByStatusNotAndDueAtIsNotNullOrderByDueAtAsc("completed");
        for (TodoItem todoItem : todoItems) {
            if (!todoItem.isReminderEnabled()) {
                // Skip todos that do not want reminder delivery entries.
                continue;
            }

            List<ReminderRule> rules = reminderRuleRepository.findByUserIdAndEnabledTrue(todoItem.getUser().getId());
            for (ReminderRule rule : rules) {
                scheduleDeliveryIfMissing(rule, todoItem);
            }
        }
    }

    /**
     * Sends or simulates due email reminders, depending on mail configuration.
     */
    @Scheduled(fixedDelayString = "${app.reminders.dispatch-ms:90000}")
    @Transactional
    public void dispatchEmailReminders() {
        // Make sure email reminder entries exist before trying to send them.
        scheduleReminderDeliveries();
        List<ReminderDelivery> deliveries = reminderDeliveryRepository
                .findByReminderRuleChannelAndScheduledForLessThanEqualAndSentAtIsNullOrderByScheduledForAsc(
                        "email",
                        LocalDateTime.now()
                );

        for (ReminderDelivery delivery : deliveries) {
            if (mailEnabled && mailSenderProvider.getIfAvailable() != null) {
                sendReminderEmail(delivery);
                delivery.setStatus("sent");
            } else {
                delivery.setStatus("simulated");
            }
            delivery.setSentAt(LocalDateTime.now());
            reminderDeliveryRepository.save(delivery);
        }
    }

    /**
     * Creates one reminder delivery entry if this rule and todo do not already have one.
     */
    private void scheduleDeliveryIfMissing(ReminderRule rule, TodoItem todoItem) {
        reminderDeliveryRepository.findByReminderRuleIdAndTodoItemId(rule.getId(), todoItem.getId())
                .orElseGet(() -> {
                    ReminderDelivery delivery = new ReminderDelivery();
                    delivery.setReminderRule(rule);
                    delivery.setTodoItem(todoItem);
                    delivery.setScheduledFor(todoItem.getDueAt().minusMinutes(rule.getOffsetMinutes()));
                    delivery.setStatus("pending");
                    return reminderDeliveryRepository.save(delivery);
                });
    }

    /**
     * Sends a single reminder email for the provided delivery record.
     */
    private void sendReminderEmail(ReminderDelivery delivery) {
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            return;
        }

        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(delivery.getReminderRule().getUser().getEmail());
        message.setSubject("Canvas todo reminder: " + delivery.getTodoItem().getTitle());
        message.setText(
                "Reminder: " + delivery.getTodoItem().getTitle()
                        + "\nDue at: " + delivery.getTodoItem().getDueAt()
                        + "\nCourse: " + (delivery.getTodoItem().getCourse() == null
                        ? "No course"
                        : delivery.getTodoItem().getCourse().getCourseName())
        );
        mailSender.send(message);
    }

    /**
     * Converts a reminder delivery entity into the API response shape.
     */
    private ReminderResponse toResponse(ReminderDelivery delivery) {
        TodoItem todoItem = delivery.getTodoItem();
        return new ReminderResponse(
                delivery.getId(),
                delivery.getReminderRule().getChannel(),
                delivery.getScheduledFor().toString(),
                todoItem.getId(),
                todoItem.getTitle(),
                todoItem.getDueAt() == null ? null : todoItem.getDueAt().toString(),
                todoItem.getCourse() == null ? null : todoItem.getCourse().getCourseName(),
                delivery.getStatus()
        );
    }
}
