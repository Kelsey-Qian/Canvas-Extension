package com.chatbot.service;

import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatTranscriptMessage;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ChatMessage;
import com.chatbot.repository.ChatMessageRepository;
import com.chatbot.repository.ChatSessionRepository;
import com.chatbot.repository.CourseRepository;
import org.junit.jupiter.api.BeforeEach;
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

    @BeforeEach
    void setUp() {
        when(restTemplateBuilder.build()).thenReturn(restTemplate);
        chatService = new ChatService(
                chatSessionRepository,
                chatMessageRepository,
                courseRepository,
                currentUserService,
                restTemplateBuilder,
                "http://llm.test"
        );
        when(courseRepository.findByCanvasCourseId(any())).thenReturn(Optional.empty());
    }

    @Test
    void sendMessageReturnsAssistantAnswerEvenWhenTranscriptLoadFails() {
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
        assertTrue(response.messages().isEmpty());
    }

    @Test
    void sendMessageReturnsUnavailableFallbackWhenLlmCallFails() {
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
        assertTrue(response.messages().isEmpty());
        verify(chatMessageRepository, never()).findBySessionIdOrderByCreatedAtAsc(any());
    }

    @Test
    void sendMessageFallsBackToRequestThreadIdWhenResponseOmitsIt() {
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
        assertEquals("Persisted reply", transcriptMessage.content());
        assertNotNull(transcriptMessage.createdAt());
    }

    @Test
    void sendMessageReturnsStructuredUiEffectsFromLlmResponse() {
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
}
