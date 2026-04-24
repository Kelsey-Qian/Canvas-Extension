package com.chatbot.service;

import com.chatbot.dto.ChatAssistantPayload;
import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatSessionResponse;
import com.chatbot.dto.ChatTranscriptMessage;
import com.chatbot.dto.PiazzaFolderSelectionRequest;
import com.chatbot.dto.PiazzaFolderSelectionResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ChatMessage;
import com.chatbot.entity.ChatSession;
import com.chatbot.entity.Course;
import com.chatbot.repository.ChatMessageRepository;
import com.chatbot.repository.ChatSessionRepository;
import com.chatbot.repository.CourseRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ChatServiceTest {

    @Mock
    private ChatSessionRepository chatSessionRepository;

    @Mock
    private ChatMessageRepository chatMessageRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private RestTemplateBuilder restTemplateBuilder;

    @Mock
    private RestTemplate restTemplate;

    private ChatService chatService;

    @Test
    void sendMessageReturnsAssistantAnswerEvenWhenTranscriptLoadFails() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(Map.of(
                "threadId", "17",
                "answer", "Hello from the assistant",
                "citations", List.of("Canvas context: course")
        ));
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenThrow(new IllegalStateException("transcript query failed"));

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertEquals(17L, response.threadId());
        assertEquals("Hello from the assistant", response.answer());
        assertEquals(List.of("Canvas context: course"), response.citations());
        assertNull(response.assistantPayload());
        assertTrue(response.messages().isEmpty());
    }

    @Test
    void sendMessageReturnsUnavailableFallbackWhenLlmCallFails() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenThrow(new RuntimeException("connection refused"));

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertNull(response.threadId());
        assertEquals(
                "LLM service is currently unavailable. Please try again later.",
                response.answer()
        );
        assertEquals(List.of("Error: connection refused"), response.citations());
        assertNull(response.assistantPayload());
        assertTrue(response.messages().isEmpty());
        verify(chatMessageRepository, never()).findBySessionIdOrderByCreatedAtAsc(any());
    }

    @Test
    void sendMessageFallsBackToRequestThreadIdWhenResponseOmitsIt() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        Map<String, Object> responsePayload = new HashMap<>();
        responsePayload.put("answer", "Reply without a thread id");
        responsePayload.put("citations", List.of("Thread ID reused"));

        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(responsePayload);
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(29L))
                .thenReturn(List.of(buildMessage(301L, "assistant", "Persisted reply")));

        ChatReplyResponse response = chatService.sendMessage(buildRequest("29"));

        assertEquals(29L, response.threadId());
        assertEquals("Reply without a thread id", response.answer());
        assertEquals(List.of("Thread ID reused"), response.citations());
        assertEquals(1, response.messages().size());

        ChatTranscriptMessage transcriptMessage = response.messages().get(0);
        assertEquals(301L, transcriptMessage.id());
        assertEquals("assistant", transcriptMessage.role());
        assertEquals("Reply without a thread id", transcriptMessage.content());
        assertNotNull(transcriptMessage.createdAt());
        assertNull(transcriptMessage.assistantPayload());
    }

    @Test
    void sendMessageReturnsStructuredUiEffectsFromLlmResponse() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        Map<String, Object> responsePayload = new HashMap<>();
        responsePayload.put("threadId", "17");
        responsePayload.put("answer", "Todo updated.");
        responsePayload.put("uiEffects", List.of(
                Map.of("target", "todo", "action", "refresh"),
                Map.of("target", "reminder", "action", "refresh")
        ));

        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(responsePayload);
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of());

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertEquals(2, response.uiEffects().size());
        assertEquals("todo", response.uiEffects().get(0).target());
        assertEquals("refresh", response.uiEffects().get(0).action());
        assertEquals("reminder", response.uiEffects().get(1).target());
        assertEquals("refresh", response.uiEffects().get(1).action());
    }

    @Test
    void sendMessageReturnsStructuredAssistantPayloadFromLlmResponse() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        Map<String, Object> responsePayload = new HashMap<>();
        responsePayload.put("threadId", "17");
        responsePayload.put(
                "answer",
                "I've prepared an email draft for Scott Swanson. Review it below before opening your mail composer."
        );
        responsePayload.put(
                "assistantPayload",
                Map.of(
                        "type", "email_draft",
                        "subject", "Project question",
                        "body", "Dear Professor Swanson,\n\nCould you clarify the milestone?",
                        "recipient", Map.of(
                                "name", "Scott Swanson",
                                "email", "swanson@wisc.edu",
                                "role", "instructor"
                        )
                )
        );

        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(responsePayload);
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of());

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertNotNull(response.assistantPayload());
        assertEquals("email_draft", response.assistantPayload().type());
        assertEquals("Project question", response.assistantPayload().subject());
        assertEquals("swanson@wisc.edu", response.assistantPayload().recipient().email());
    }

    @Test
    void getSessionsReturnsStoredTranscriptForCurrentUser() {
        chatService = createChatService();
        AppUser user = buildUser();
        Course course = buildCourse(51L, 500438L, "CS 506");
        ChatSession session = new ChatSession();
        ReflectionTestUtils.setField(session, "id", 17L);
        session.setUser(user);
        session.setCourse(course);
        session.setTitle("Canvas AI Chat");
        session.setCanvasPageUrl("https://canvas.wisc.edu/courses/500438");
        session.setCanvasContextType("course");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(chatSessionRepository.findByUserIdOrderByUpdatedAtDesc(11L))
                .thenReturn(List.of(session));
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of(
                        buildMessage(401L, "user", "What is due this week?"),
                        buildMessage(402L, "assistant", "Two assignments are due this week.")
                ));

        List<ChatSessionResponse> responses = chatService.getSessions();

        assertEquals(1, responses.size());
        assertEquals(17L, responses.get(0).threadId());
        assertEquals("Canvas AI Chat", responses.get(0).title());
        assertEquals(51L, responses.get(0).courseId());
        assertEquals("course", responses.get(0).contextType());
        assertEquals(2, responses.get(0).messages().size());
        assertEquals("assistant", responses.get(0).messages().get(1).role());
        assertNull(responses.get(0).messages().get(1).assistantPayload());
    }

    @Test
    void sendMessageIgnoresMalformedUiEffectEntries() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        Map<String, Object> responsePayload = new HashMap<>();
        responsePayload.put("threadId", "17");
        responsePayload.put("answer", "Reminder refreshed.");
        responsePayload.put("uiEffects", List.of(
                Map.of("target", "todo"),
                Map.of("action", "refresh"),
                Map.of("target", "", "action", "refresh"),
                Map.of("target", "reminder", "action", "refresh"),
                "unexpected"
        ));

        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(responsePayload);
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of());

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertEquals(1, response.uiEffects().size());
        assertEquals("reminder", response.uiEffects().get(0).target());
        assertEquals("refresh", response.uiEffects().get(0).action());
    }

    @Test
    void sendMessageReturnsNullThreadWhenLlmThreadIdIsInvalid() {
        chatService = createChatService();
        stubMissingCourseLookup();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        when(restTemplate.postForObject(
                eq("http://llm.test/chat"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(Map.of(
                "threadId", "not-a-number",
                "answer", "Reply from the assistant",
                "citations", "Canvas context: course"
        ));

        ChatReplyResponse response = chatService.sendMessage(buildRequest(null));

        assertNull(response.threadId());
        assertEquals("Reply from the assistant", response.answer());
        assertEquals(List.of("Canvas context: course"), response.citations());
        assertNull(response.assistantPayload());
        assertTrue(response.messages().isEmpty());
    }

    @Test
    void getSessionsParsesStoredDraftMarkersIntoStructuredTranscriptPayload() {
        chatService = createChatService();
        AppUser user = buildUser();
        ChatSession session = new ChatSession();
        ReflectionTestUtils.setField(session, "id", 17L);
        session.setUser(user);
        session.setTitle("Canvas AI Chat");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(chatSessionRepository.findByUserIdOrderByUpdatedAtDesc(11L))
                .thenReturn(List.of(session));
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of(
                        buildMessage(
                                402L,
                                "assistant",
                                "EMAIL_RECIPIENT\n"
                                        + "Name: Scott Swanson\n"
                                        + "Email: swanson@wisc.edu\n"
                                        + "Role: instructor\n"
                                        + "END_EMAIL_RECIPIENT\n"
                                        + "EMAIL_DRAFT\n"
                                        + "Subject: Project question\n"
                                        + "Body:\n"
                                        + "Dear Professor Swanson,\n\nCould you clarify the milestone?\n"
                                        + "END_EMAIL_DRAFT"
                        )
                ));

        List<ChatSessionResponse> responses = chatService.getSessions();
        ChatTranscriptMessage transcriptMessage = responses.get(0).messages().get(0);
        ChatAssistantPayload assistantPayload = transcriptMessage.assistantPayload();

        assertEquals(
                "I've prepared an email draft for Scott Swanson. Review it below before opening your mail composer.",
                transcriptMessage.content()
        );
        assertNotNull(assistantPayload);
        assertEquals("email_draft", assistantPayload.type());
        assertEquals("Project question", assistantPayload.subject());
        assertEquals("swanson@wisc.edu", assistantPayload.recipient().email());
    }

    @Test
    void getSessionsParsesStoredJsonAssistantEnvelopeIntoStructuredTranscriptPayload() {
        chatService = createChatService();
        AppUser user = buildUser();
        ChatSession session = new ChatSession();
        ReflectionTestUtils.setField(session, "id", 17L);
        session.setUser(user);
        session.setTitle("Canvas AI Chat");

        when(currentUserService.getDefaultUser()).thenReturn(user);
        when(chatSessionRepository.findByUserIdOrderByUpdatedAtDesc(11L))
                .thenReturn(List.of(session));
        when(chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(17L))
                .thenReturn(List.of(
                        buildMessage(
                                402L,
                                "assistant",
                                "{\"display\":\"I've prepared an email draft for Scott Swanson. Review it below before opening your mail composer.\","
                                        + "\"assistantPayload\":{\"type\":\"email_draft\",\"subject\":\"Project question\","
                                        + "\"body\":\"Dear Professor Swanson,\\n\\nCould you clarify the milestone?\","
                                        + "\"recipient\":{\"name\":\"Scott Swanson\",\"email\":\"swanson@wisc.edu\",\"role\":\"instructor\"}}}"
                        )
                ));

        List<ChatSessionResponse> responses = chatService.getSessions();
        ChatTranscriptMessage transcriptMessage = responses.get(0).messages().get(0);
        ChatAssistantPayload assistantPayload = transcriptMessage.assistantPayload();

        assertEquals(
                "I've prepared an email draft for Scott Swanson. Review it below before opening your mail composer.",
                transcriptMessage.content()
        );
        assertNotNull(assistantPayload);
        assertEquals("email_draft", assistantPayload.type());
        assertEquals("Project question", assistantPayload.subject());
        assertEquals("swanson@wisc.edu", assistantPayload.recipient().email());
    }

    @Test
    void selectPiazzaFolderReturnsEmptyFallbackWhenLlmReturnsNull() {
        chatService = createChatService();
        when(currentUserService.getDefaultUser()).thenReturn(buildUser());
        when(restTemplate.postForObject(
                eq("http://llm.test/chat/piazza-folder-selection"),
                any(HttpEntity.class),
                eq(PiazzaFolderSelectionResponse.class)
        )).thenReturn(null);

        PiazzaFolderSelectionResponse response = chatService.selectPiazzaFolder(
                new PiazzaFolderSelectionRequest(
                        "CS 506",
                        "Question about week 5 project",
                        "Where should I submit the milestone?",
                        List.of("General", "Assignments")
                )
        );

        assertNull(response.selectedIndex());
        assertNull(response.reason());
        assertEquals(false, response.usedFallback());
    }

    private AppUser buildUser() {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", 11L);
        user.setCanvasId(1001L);
        user.setFullName("Test User");
        user.setEmail("student@example.com");
        user.setApiToken("canvas-token");
        return user;
    }

    private ChatRequest buildRequest(String threadId) {
        return new ChatRequest(
                threadId,
                500438L,
                "Canvas AI Chat",
                "https://canvas.wisc.edu/courses/500438",
                "course",
                "What is due this week?",
                "Page content"
        );
    }

    private ChatMessage buildMessage(Long id, String role, String content) {
        ChatMessage message = new ChatMessage();
        ReflectionTestUtils.setField(message, "id", id);
        ReflectionTestUtils.setField(message, "createdAt", LocalDateTime.of(2026, 4, 24, 10, 30));
        message.setRoleType(role);
        message.setContent(content);
        return message;
    }

    private Course buildCourse(Long id, Long canvasCourseId, String courseName) {
        Course course = new Course();
        ReflectionTestUtils.setField(course, "id", id);
        course.setCanvasCourseId(canvasCourseId);
        course.setCourseName(courseName);
        return course;
    }

    private void stubMissingCourseLookup() {
        when(courseRepository.findByCanvasCourseId(any())).thenReturn(Optional.empty());
    }

    private ChatService createChatService() {
        when(restTemplateBuilder.build()).thenReturn(restTemplate);
        return new ChatService(
                chatSessionRepository,
                chatMessageRepository,
                courseRepository,
                currentUserService,
                restTemplateBuilder,
                "http://llm.test"
        );
    }
}
