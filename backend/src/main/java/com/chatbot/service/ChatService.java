package com.chatbot.service;

import com.chatbot.dto.ChatAssistantCourse;
import com.chatbot.dto.ChatAssistantPayload;
import com.chatbot.dto.ChatAssistantRecipient;
import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatSessionResponse;
import com.chatbot.dto.ChatTranscriptMessage;
import com.chatbot.dto.ChatUiEffect;
import com.chatbot.dto.PiazzaFolderSelectionRequest;
import com.chatbot.dto.PiazzaFolderSelectionResponse;
import com.chatbot.entity.AppUser;
import com.chatbot.entity.ChatMessage;
import com.chatbot.entity.ChatSession;
import com.chatbot.entity.Course;
import com.chatbot.repository.ChatMessageRepository;
import com.chatbot.repository.ChatSessionRepository;
import com.chatbot.repository.CourseRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Proxy service that forwards chat requests to the LLM service.
 * All chat message persistence is handled by the LLM service.
 */
@Service
public class ChatService {
    private static final Logger log = LoggerFactory.getLogger(ChatService.class);

    private final ChatSessionRepository chatSessionRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final CourseRepository courseRepository;
    private final CurrentUserService currentUserService;
    private final RestTemplate restTemplate;
    private final String llmServiceUrl;
    private final ChatAssistantPayloadParser assistantPayloadParser = new ChatAssistantPayloadParser();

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
        Map<String, Object> response;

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
            Map<String, Object> llmResponse = restTemplate.postForObject(
                    llmServiceUrl + "/chat",
                    entity,
                    Map.class
            );
            response = llmResponse;
        } catch (Exception e) {
            log.error(
                    "Failed to call LLM service. requestThreadId={}, canvasCourseId={}, "
                            + "localCourseId={}",
                    request.threadId(),
                    canvasCourseId,
                    localCourseId,
                    e
            );
            return new ChatReplyResponse(
                    null,
                    "LLM service is currently unavailable. Please try again later.",
                    List.of("Error: " + buildSafeErrorMessage(e)),
                    null,
                    List.of(),
                    List.of()
            );
        }

        if (response != null) {
            String answer = readAnswer(response);
            List<String> citations = readCitations(response);
            List<ChatUiEffect> uiEffects = readUiEffects(response);
            ChatAssistantPayload assistantPayload = readAssistantPayload(response);
            Long sessionId = readSessionId(response, request.threadId());

            if (assistantPayload == null) {
                ChatAssistantPayloadParser.ParsedAssistantMessage parsedAnswer =
                        assistantPayloadParser.parseMessage(answer);
                answer = parsedAnswer.content();
                assistantPayload = parsedAnswer.assistantPayload();
            }

            if (sessionId == null) {
                log.error("LLM response did not contain a usable threadId: {}", response);
                return new ChatReplyResponse(
                        null,
                        answer,
                        citations,
                        assistantPayload,
                        List.of(),
                        uiEffects
                );
            }

            List<ChatTranscriptMessage> transcript = hydrateLatestAssistantTranscript(
                    loadTranscript(sessionId),
                    answer,
                    assistantPayload
            );

            return new ChatReplyResponse(
                    sessionId,
                    answer,
                    citations,
                    assistantPayload,
                    transcript,
                    uiEffects
            );
        }

        return new ChatReplyResponse(
                null,
                "No response from LLM service.",
                List.of(),
                null,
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
            log.error("Failed to call LLM service for Piazza folder selection", e);
            return new PiazzaFolderSelectionResponse(
                    null,
                    "Folder selection service is currently unavailable.",
                    false
            );
        }
    }

    private Long readSessionId(Map<String, Object> response, String fallbackThreadId) {
        String resolvedThreadId = normalizeThreadId(response.get("threadId"));
        if (resolvedThreadId == null) {
            resolvedThreadId = normalizeThreadId(fallbackThreadId);
            if (resolvedThreadId != null) {
                log.warn(
                        "LLM response omitted threadId. Falling back to request threadId={}",
                        resolvedThreadId
                );
            }
        }

        if (resolvedThreadId == null) {
            return null;
        }

        try {
            return Long.parseLong(resolvedThreadId);
        } catch (NumberFormatException e) {
            log.error("Invalid threadId '{}' returned from LLM service", resolvedThreadId, e);
            return null;
        }
    }

    private String normalizeThreadId(Object rawThreadId) {
        if (rawThreadId == null) {
            return null;
        }

        String normalizedThreadId = String.valueOf(rawThreadId).trim();
        if (normalizedThreadId.isBlank() || "null".equalsIgnoreCase(normalizedThreadId)) {
            return null;
        }

        return normalizedThreadId;
    }

    private String readAnswer(Map<String, Object> response) {
        Object rawAnswer = response.get("answer");
        if (rawAnswer == null) {
            return "No response generated.";
        }

        String answer = String.valueOf(rawAnswer);
        return answer.isBlank() ? "No response generated." : answer;
    }

    private List<String> readCitations(Map<String, Object> response) {
        Object rawCitations = response.get("citations");
        if (rawCitations instanceof List<?> citationList) {
            return citationList.stream()
                    .filter(Objects::nonNull)
                    .map(String::valueOf)
                    .toList();
        }

        if (rawCitations instanceof String citation && !citation.isBlank()) {
            return List.of(citation);
        }

        return List.of();
    }

    private List<ChatUiEffect> readUiEffects(Map<String, Object> response) {
        Object rawUiEffects = response.get("uiEffects");
        if (!(rawUiEffects instanceof List<?> effectList)) {
            return List.of();
        }

        return effectList.stream()
                .filter(Map.class::isInstance)
                .map(Map.class::cast)
                .map(this::toUiEffect)
                .filter(Objects::nonNull)
                .toList();
    }

    private ChatAssistantPayload readAssistantPayload(Map<String, Object> response) {
        Object rawAssistantPayload = response.get("assistantPayload");
        if (!(rawAssistantPayload instanceof Map<?, ?> assistantPayloadMap)) {
            return null;
        }

        return toAssistantPayload(assistantPayloadMap);
    }

    private ChatAssistantPayload toAssistantPayload(Map<?, ?> rawPayload) {
        String type = readNullableString(rawPayload.get("type"));
        String body = readNullableString(rawPayload.get("body"));
        if (type == null || body == null) {
            return null;
        }

        ChatAssistantRecipient recipient = null;
        if (rawPayload.get("recipient") instanceof Map<?, ?> rawRecipient) {
            String email = readNullableString(rawRecipient.get("email"));
            if (email != null) {
                recipient = new ChatAssistantRecipient(
                        readNullableString(rawRecipient.get("name")),
                        email,
                        readNullableString(rawRecipient.get("role"))
                );
            }
        }

        ChatAssistantCourse course = null;
        if (rawPayload.get("course") instanceof Map<?, ?> rawCourse) {
            Long canvasCourseId = readNullableLong(rawCourse.get("canvasCourseId"));
            String courseName = readNullableString(rawCourse.get("courseName"));
            String piazzaCanvasUrl = readNullableString(rawCourse.get("piazzaCanvasUrl"));
            if (canvasCourseId != null || courseName != null || piazzaCanvasUrl != null) {
                course = new ChatAssistantCourse(canvasCourseId, courseName, piazzaCanvasUrl);
            }
        }

        if ("email_draft".equals(type) && readNullableString(rawPayload.get("subject")) != null) {
            return new ChatAssistantPayload(
                    type,
                    readNullableString(rawPayload.get("subject")),
                    null,
                    body,
                    recipient,
                    null
            );
        }

        if ("piazza_draft".equals(type) && readNullableString(rawPayload.get("title")) != null) {
            return new ChatAssistantPayload(
                    type,
                    null,
                    readNullableString(rawPayload.get("title")),
                    body,
                    null,
                    course
            );
        }

        return null;
    }

    private ChatUiEffect toUiEffect(Map<?, ?> rawEffect) {
        Object rawTarget = rawEffect.get("target");
        Object rawAction = rawEffect.get("action");

        if (!(rawTarget instanceof String target) || target.isBlank()) {
            return null;
        }

        if (!(rawAction instanceof String action) || action.isBlank()) {
            return null;
        }

        return new ChatUiEffect(target, action);
    }

    private List<ChatTranscriptMessage> loadTranscript(Long sessionId) {
        try {
            return chatMessageRepository.findBySessionIdOrderByCreatedAtAsc(sessionId)
                    .stream()
                    .map(this::toTranscript)
                    .toList();
        } catch (Exception e) {
            log.warn("Failed to load transcript for chat session {}", sessionId, e);
            return List.of();
        }
    }

    private List<ChatTranscriptMessage> hydrateLatestAssistantTranscript(
            List<ChatTranscriptMessage> transcript,
            String answer,
            ChatAssistantPayload assistantPayload
    ) {
        if (transcript.isEmpty()) {
            return transcript;
        }

        for (int index = transcript.size() - 1; index >= 0; index--) {
            ChatTranscriptMessage message = transcript.get(index);
            if (!"assistant".equalsIgnoreCase(message.role())) {
                continue;
            }

            String resolvedContent =
                    answer == null || answer.isBlank() ? message.content() : answer;
            ChatAssistantPayload resolvedPayload =
                    assistantPayload != null ? assistantPayload : message.assistantPayload();

            if (
                    Objects.equals(resolvedContent, message.content())
                            && Objects.equals(resolvedPayload, message.assistantPayload())
            ) {
                return transcript;
            }

            List<ChatTranscriptMessage> hydratedTranscript = new ArrayList<>(transcript);
            hydratedTranscript.set(
                    index,
                    new ChatTranscriptMessage(
                            message.id(),
                            message.role(),
                            resolvedContent,
                            message.createdAt(),
                            resolvedPayload
                    )
            );
            return hydratedTranscript;
        }

        return transcript;
    }

    private String buildSafeErrorMessage(Exception exception) {
        String message = exception.getMessage();
        if (message == null || message.isBlank()) {
            return exception.getClass().getSimpleName();
        }
        return message;
    }

    private String readNullableString(Object rawValue) {
        if (rawValue == null) {
            return null;
        }

        String value = String.valueOf(rawValue).trim();
        return value.isBlank() ? null : value;
    }

    private Long readNullableLong(Object rawValue) {
        String value = readNullableString(rawValue);
        if (value == null) {
            return null;
        }

        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            return null;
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
        String content = message.getContent();
        ChatAssistantPayload assistantPayload = null;

        if ("assistant".equalsIgnoreCase(message.getRoleType())) {
            ChatAssistantPayloadParser.ParsedAssistantMessage parsedMessage =
                    assistantPayloadParser.parseMessage(content);
            content = parsedMessage.content();
            assistantPayload = parsedMessage.assistantPayload();
        }

        return new ChatTranscriptMessage(
                message.getId(),
                message.getRoleType(),
                content,
                message.getCreatedAt() == null ? null : message.getCreatedAt().toString(),
                assistantPayload
        );
    }
}
