package com.chatbot.controller;

import com.chatbot.dto.ChatAssistantPayload;
import com.chatbot.dto.ChatAssistantRecipient;
import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatSessionResponse;
import com.chatbot.dto.ChatTranscriptMessage;
import com.chatbot.dto.ChatUiEffect;
import com.chatbot.dto.PiazzaFolderSelectionResponse;
import com.chatbot.service.ChatService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for ChatController verifying chat session and message contracts.
 */
@WebMvcTest(ChatController.class)
class ChatControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ChatService chatService;

    /**
     * Checks that GET /api/chat/sessions returns serialized session history.
     */
    @Test
    void getSessionsReturnsSerializedChatHistory() throws Exception {
        when(chatService.getSessions()).thenReturn(List.of(
                new ChatSessionResponse(
                        17L,
                        "Canvas AI Chat",
                        51L,
                        "https://canvas.wisc.edu/courses/500438",
                        "course",
                        List.of(
                                new ChatTranscriptMessage(
                                        301L,
                                        "user",
                                        "What is due this week?",
                                        "2026-04-24T10:00",
                                        null
                                ),
                                new ChatTranscriptMessage(
                                        302L,
                                        "assistant",
                                        "Two assignments are due this week.",
                                        "2026-04-24T10:01",
                                        null
                                )
                        )
                )
        ));

        mockMvc.perform(get("/api/chat/sessions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].threadId").value(17))
                .andExpect(jsonPath("$[0].title").value("Canvas AI Chat"))
                .andExpect(jsonPath("$[0].courseId").value(51))
                .andExpect(jsonPath("$[0].pageUrl").value("https://canvas.wisc.edu/courses/500438"))
                .andExpect(jsonPath("$[0].contextType").value("course"))
                .andExpect(jsonPath("$[0].messages[0].role").value("user"))
                .andExpect(jsonPath("$[0].messages[1].content")
                        .value("Two assignments are due this week."));
    }

    /**
     * Checks that POST /api/chat/messages returns the assistant payload including UI effects.
     */
    @Test
    void sendMessageReturnsAssistantReplyPayload() throws Exception {
        when(chatService.sendMessage(any(ChatRequest.class))).thenReturn(
                new ChatReplyResponse(
                        17L,
                        "Todo updated.",
                        List.of("Canvas context: course", "Thread ID: 17"),
                        new ChatAssistantPayload(
                                "email_draft",
                                "Project question",
                                null,
                                "Dear Professor Swanson,\n\nCould you clarify the milestone?",
                                new ChatAssistantRecipient(
                                        "Scott Swanson",
                                        "swanson@wisc.edu",
                                        "instructor"
                                ),
                                null
                        ),
                        List.of(
                                new ChatTranscriptMessage(
                                        401L,
                                        "assistant",
                                        "Todo updated.",
                                        "2026-04-24T10:02",
                                        null
                                )
                        ),
                        List.of(
                                new ChatUiEffect("todo", "refresh"),
                                new ChatUiEffect("reminder", "refresh")
                        )
                )
        );

        mockMvc.perform(post("/api/chat/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "threadId": "17",
                                  "courseId": 500438,
                                  "title": "Canvas AI Chat",
                                  "pageUrl": "https://canvas.wisc.edu/courses/500438",
                                  "contextType": "course",
                                  "message": "Mark my week 5 todo complete",
                                  "pageContext": "Visible assignment content"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.threadId").value(17))
                .andExpect(jsonPath("$.answer").value("Todo updated."))
                .andExpect(jsonPath("$.citations[0]").value("Canvas context: course"))
                .andExpect(jsonPath("$.assistantPayload.type").value("email_draft"))
                .andExpect(jsonPath("$.assistantPayload.recipient.email").value("swanson@wisc.edu"))
                .andExpect(jsonPath("$.messages[0].id").value(401))
                .andExpect(jsonPath("$.uiEffects[0].target").value("todo"))
                .andExpect(jsonPath("$.uiEffects[1].target").value("reminder"));
    }

    /**
     * Checks that POST /api/chat/piazza/folder-selection returns the structured folder choice.
     */
    @Test
    void selectPiazzaFolderReturnsStructuredRecommendation() throws Exception {
        when(chatService.selectPiazzaFolder(any())).thenReturn(
                new PiazzaFolderSelectionResponse(2, "Matches assignment questions.", false)
        );

        mockMvc.perform(post("/api/chat/piazza/folder-selection")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "courseName": "CS 506",
                                  "draftTitle": "Question about week 5 project",
                                  "draftBody": "Where should I submit the milestone?",
                                  "folderOptions": ["General", "Assignments", "Exams"]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.selectedIndex").value(2))
                .andExpect(jsonPath("$.reason").value("Matches assignment questions."))
                .andExpect(jsonPath("$.usedFallback").value(false));
    }
}
