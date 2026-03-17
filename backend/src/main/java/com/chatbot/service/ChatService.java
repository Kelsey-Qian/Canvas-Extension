package com.chatbot.service;

import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatSessionResponse;
import com.chatbot.dto.ChatTranscriptMessage;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ChatMessage;
import com.chatbot.entity.ChatSession;
import com.chatbot.entity.Course;
import com.chatbot.repository.ChatMessageRepository;
import com.chatbot.repository.ChatSessionRepository;
import com.chatbot.repository.CourseRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

/**
 * Persists chat history and bridges backend chat requests to the LLM service.
 */
@Service
public class ChatService {

    private final ChatSessionRepository chatSessionRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final CourseRepository courseRepository;
    private final CurrentUserService currentUserService;
    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;
    private final String llmServiceUrl;

    public ChatService(
            ChatSessionRepository chatSessionRepository,
            ChatMessageRepository chatMessageRepository,
            CourseRepository courseRepository,
            CurrentUserService currentUserService,
            RestTemplateBuilder restTemplateBuilder,
            ObjectMapper objectMapper,
            @Value("${llm.service.url:http://localhost:8001}") String llmServiceUrl
    ) {
        this.chatSessionRepository = chatSessionRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.courseRepository = courseRepository;
        this.currentUserService = currentUserService;
        this.restTemplate = restTemplateBuilder.build();
        this.objectMapper = objectMapper;
        this.llmServiceUrl = llmServiceUrl;
    }

    /**
     * Returns persisted chat sessions for the current default user.
     *
     * @return chat sessions with their stored transcripts
     */
    @Transactional(readOnly = true)
    public List<ChatSessionResponse> getSessions() {
        AppUser user = currentUserService.getDefaultUser();
        return chatSessionRepository.findByUserIdOrderByUpdatedAtDesc(user.getId())
                .stream()
                .map(this::toSessionResponse)
                .toList();
    }

    /**
     * Stores a user message, requests an assistant reply, and returns the
     * refreshed transcript.
     *
     * @param request chat payload from the client
     * @return reply plus transcript for the active session
     */
    @Transactional
    public ChatReplyResponse sendMessage(ChatRequest request) {
        AppUser user = currentUserService.getDefaultUser();
        ChatSession session = resolveSession(request, user);

        ChatMessage userMessage = new ChatMessage();
        userMessage.setSession(session);
        userMessage.setRoleType("user");
        userMessage.setContent(request.message());
        chatMessageRepository.save(userMessage);

        Map<String, Object> llmReply = getLlmReply(request, session);
        @SuppressWarnings("unchecked")
        List<String> citations = (List<String>) llmReply.getOrDefault("citations", List.of());
        String answer = String.valueOf(llmReply.getOrDefault("answer", "No response generated."));

        ChatMessage assistantMessage = new ChatMessage();
        assistantMessage.setSession(session);
        assistantMessage.setRoleType("assistant");
        assistantMessage.setContent(answer);
        assistantMessage.setCitationsJson(writeJson(citations));
        chatMessageRepository.save(assistantMessage);

        return new ChatReplyResponse(
                session.getId(),
                answer,
                citations,
                chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(session.getId())
                        .stream()
                        .map(this::toTranscript)
                        .toList()
        );
    }

    /**
     * Finds an existing session or creates a new one for the request context.
     */
    private ChatSession resolveSession(ChatRequest request, AppUser user) {
        if (request.sessionId() != null) {
            return chatSessionRepository.findById(request.sessionId())
                    .orElseThrow(() -> new IllegalArgumentException("Chat session not found"));
        }

        ChatSession session = new ChatSession();
        session.setUser(user);
        session.setTitle(request.title() == null || request.title().isBlank() ? "Canvas AI chat" : request.title());
        session.setCanvasPageUrl(request.pageUrl());
        session.setCanvasContextType(request.contextType());

        if (request.courseId() != null) {
            Course course = courseRepository.findById(request.courseId())
                    .orElseThrow(() -> new IllegalArgumentException("Course not found"));
            session.setCourse(course);
        }

        return chatSessionRepository.save(session);
    }

    /**
     * Calls the external LLM service and falls back to a local placeholder
     * response if the service is unavailable.
     */
    private Map<String, Object> getLlmReply(ChatRequest request, ChatSession session) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(Map.of(
                    "sessionId", session.getId(),
                    "courseId", request.courseId(),
                    "message", request.message(),
                    "contextType", request.contextType(),
                    "pageUrl", request.pageUrl()
            ), headers);

            @SuppressWarnings("unchecked")
            Map<String, Object> response = restTemplate.postForObject(
                    llmServiceUrl + "/chat",
                    entity,
                    Map.class
            );

            if (response != null) {
                return response;
            }
        } catch (Exception ignored) {
        }

        return Map.of(
                "answer", "Spring Boot stored the message and returned a backend response.",
                "citations", List.of(
                        "Canvas page context: " + (request.contextType() == null ? "unknown" : request.contextType()),
                        "Session " + session.getId()
                )
        );
    }

    /**
     * Maps a session entity into the API response shape.
     */
    private ChatSessionResponse toSessionResponse(ChatSession session) {
        return new ChatSessionResponse(
                session.getId(),
                session.getTitle(),
                session.getCourse() == null ? null : session.getCourse().getId(),
                session.getCanvasPageUrl(),
                session.getCanvasContextType(),
                chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(session.getId())
                        .stream()
                        .map(this::toTranscript)
                        .toList()
        );
    }

    /**
     * Maps a stored chat message into a lightweight transcript entry.
     */
    private ChatTranscriptMessage toTranscript(ChatMessage message) {
        return new ChatTranscriptMessage(
                message.getId(),
                message.getRoleType(),
                message.getContent(),
                message.getCreatedAt().toString()
        );
    }

    /**
     * Safely serializes values that are stored as JSON text.
     */
    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            return "[]";
        }
    }
}
