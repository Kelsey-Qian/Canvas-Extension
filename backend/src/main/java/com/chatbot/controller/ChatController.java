package com.chatbot.controller;

import com.chatbot.dto.ChatReplyResponse;
import com.chatbot.dto.ChatRequest;
import com.chatbot.dto.ChatSessionResponse;
import com.chatbot.service.ChatService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes chat session history and message submission endpoints.
 */
@RestController
@RequestMapping("/api/chat")
@CrossOrigin(origins = "*")
public class ChatController {

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    /**
     * Returns the persisted chat sessions for the current default user.
     *
     * @return session summaries with transcript history
     */
    @GetMapping("/sessions")
    public List<ChatSessionResponse> getSessions() {
        return chatService.getSessions();
    }

    /**
     * Stores a user message and returns the assistant reply payload.
     *
     * @param request chat message payload and optional session context
     * @return reply content, citations, and refreshed transcript
     */
    @PostMapping("/messages")
    public ChatReplyResponse sendMessage(@RequestBody ChatRequest request) {
        return chatService.sendMessage(request);
    }
}
