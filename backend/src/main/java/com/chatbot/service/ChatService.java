package com.chatbot.service;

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
 * Proxy service that forwards chat requests to the LLM service.
 * All chat message persistence is handled by the LLM service.
 */
@Service
public class ChatService {

    private final ChatSessionRepository chatSessionRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final CourseRepository courseRepository;
    private final CurrentUserService currentUserService;
    private final RestTemplate restTemplate;
    private final String llmServiceUrl;

    public ChatService(
            ChatSessionRepository chatSessionRepository,
            ChatMessageRepository chatMessageRepository,
            CourseRepository courseRepository,
            CurrentUserService currentUserService,
            RestTemplateBuilder restTemplateBuilder,
            @Value("${llm.service.url:http://localhost:8001}") String llmServiceUrl
    ) {
        this.chatSessionRepository = chatSessionRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.courseRepository = courseRepository;
        this.currentUserService = currentUserService;
        this.restTemplate = restTemplateBuilder.build();
        this.llmServiceUrl = llmServiceUrl;
    }

    /**
     * Returns persisted chat sessions for the current default user.
     * Reads directly from the database (shared with LLM service).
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
     * Forwards chat request to LLM service with user authentication.
     * LLM service handles all message persistence and AI processing.
     *
     * @param request chat payload from the client
     * @return reply with threadId from LLM service
     */
    public ChatReplyResponse sendMessage(ChatRequest request) {
        AppUser user = currentUserService.getDefaultUser();
        Long canvasCourseId = request.courseId();
        Long localCourseId = resolveLocalCourseId(canvasCourseId);

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            if (user.getApiToken() != null && !user.getApiToken().isBlank()) {
                headers.set("X-Canvas-Token", user.getApiToken());
            }

            // Build request for LLM service (use HashMap to allow null values)
            Map<String, Object> llmRequest = new java.util.HashMap<>();
            llmRequest.put("threadId", request.threadId());
            llmRequest.put("userId", user.getId());
            llmRequest.put("courseId", localCourseId);
            llmRequest.put("canvasCourseId", canvasCourseId);
            llmRequest.put("message", request.message());
            llmRequest.put("contextType", request.contextType());
            llmRequest.put("pageUrl", request.pageUrl());
            llmRequest.put("title", request.title() != null ? request.title() : "Canvas AI Chat");
            llmRequest.put("pageContext", request.pageContext());

            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(llmRequest, headers);

            @SuppressWarnings("unchecked")
            Map<String, Object> response = restTemplate.postForObject(
                    llmServiceUrl + "/chat",
                    entity,
                    Map.class
            );

            if (response != null) {
                String threadId = String.valueOf(response.get("threadId"));
                String answer = String.valueOf(response.getOrDefault("answer", "No response generated."));
                @SuppressWarnings("unchecked")
                List<String> citations = (List<String>) response.getOrDefault("citations", List.of());

                // Fetch full conversation history from database
                Long sessionId = Long.parseLong(threadId);
                List<ChatTranscriptMessage> messages = chatMessageRepository
                        .findBySessionIdOrderByCreatedAtAsc(sessionId)
                        .stream()
                        .map(this::toTranscript)
                        .toList();

                return new ChatReplyResponse(sessionId, answer, citations, messages);
            }
        } catch (Exception e) {
            // Fallback response if LLM service is unavailable
            return new ChatReplyResponse(
                    null,
                    "LLM service is currently unavailable. Please try again later.",
                    List.of("Error: " + e.getMessage()),
                    List.of()
            );
        }

        return new ChatReplyResponse(
                null,
                "No response from LLM service.",
                List.of(),
                List.of()
        );
    }

    /**
     * Requests an LLM recommendation for which Piazza folder best fits a draft.
     *
     * @param request draft text and available Piazza folder options
     * @return structured folder recommendation
     */
    public PiazzaFolderSelectionResponse selectPiazzaFolder(PiazzaFolderSelectionRequest request) {
        AppUser user = currentUserService.getDefaultUser();

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            if (user.getApiToken() != null && !user.getApiToken().isBlank()) {
                headers.set("X-Canvas-Token", user.getApiToken());
            }

            HttpEntity<PiazzaFolderSelectionRequest> entity = new HttpEntity<>(request, headers);
            PiazzaFolderSelectionResponse response = restTemplate.postForObject(
                    llmServiceUrl + "/chat/piazza-folder-selection",
                    entity,
                    PiazzaFolderSelectionResponse.class
            );

            return response != null
                    ? response
                    : new PiazzaFolderSelectionResponse(null, null, false);
        } catch (Exception e) {
            return new PiazzaFolderSelectionResponse(
                    null,
                    "Folder selection service is currently unavailable.",
                    false
            );
        }
    }

    private Long resolveLocalCourseId(Long canvasCourseId) {
        if (canvasCourseId == null) {
            return null;
        }

        return courseRepository.findByCanvasCourseId(canvasCourseId)
                .map(Course::getId)
                .orElse(null);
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
}
