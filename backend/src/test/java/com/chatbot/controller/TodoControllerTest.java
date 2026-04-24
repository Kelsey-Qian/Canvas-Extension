package com.chatbot.controller;

import com.chatbot.dto.TodoResponse;
import com.chatbot.service.TodoService;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for TodoController verifying API contract for todo endpoints.
 */
@WebMvcTest(TodoController.class)
class TodoControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private TodoService todoService;

    /**
     * Checks that GET /api/todos returns 200 OK with the serialized todo list.
     */
    @Test
    void getTodosReturnsSerializedTodoList() throws Exception {
        when(todoService.getTodos()).thenReturn(List.of(
                new TodoResponse(
                        11L,
                        "CS 506 project",
                        "Write final report",
                        "custom",
                        "pending",
                        "high",
                        "2026-05-01T23:59",
                        true,
                        51L,
                        "CS 506",
                        null
                )
        ));

        mockMvc.perform(get("/api/todos"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(11))
                .andExpect(jsonPath("$[0].title").value("CS 506 project"))
                .andExpect(jsonPath("$[0].details").value("Write final report"))
                .andExpect(jsonPath("$[0].sourceType").value("custom"))
                .andExpect(jsonPath("$[0].status").value("pending"))
                .andExpect(jsonPath("$[0].priority").value("high"))
                .andExpect(jsonPath("$[0].dueAt").value("2026-05-01T23:59"))
                .andExpect(jsonPath("$[0].reminderEnabled").value(true))
                .andExpect(jsonPath("$[0].courseId").value(51))
                .andExpect(jsonPath("$[0].courseName").value("CS 506"))
                .andExpect(jsonPath("$[0].assignmentId").isEmpty());
    }

    /**
     * Checks that POST /api/todos returns 200 OK with the created todo response.
     */
    @Test
    void createTodoReturnsCreatedTodoResponse() throws Exception {
        when(todoService.createTodo(any())).thenReturn(
                new TodoResponse(
                        12L,
                        "Read chapter 5",
                        null,
                        "custom",
                        "pending",
                        "medium",
                        null,
                        false,
                        null,
                        null,
                        null
                )
        );

        mockMvc.perform(post("/api/todos")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Read chapter 5",
                                  "details": null,
                                  "courseId": null,
                                  "priority": null,
                                  "dueAt": null,
                                  "reminderEnabled": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(12))
                .andExpect(jsonPath("$.title").value("Read chapter 5"))
                .andExpect(jsonPath("$.sourceType").value("custom"))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.priority").value("medium"))
                .andExpect(jsonPath("$.reminderEnabled").value(false));
    }

    /**
     * Checks that PUT /api/todos/{todoId} returns 200 OK with the updated todo response.
     */
    @Test
    void updateTodoReturnsUpdatedTodoResponse() throws Exception {
        when(todoService.updateTodo(any(), any())).thenReturn(
                new TodoResponse(
                        12L,
                        "Read chapter 6",
                        "Updated notes",
                        "custom",
                        "pending",
                        "medium",
                        "2026-05-02T10:30",
                        true,
                        null,
                        "CS 506",
                        null
                )
        );

        mockMvc.perform(put("/api/todos/12")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Read chapter 6",
                                  "details": "Updated notes",
                                  "courseId": null,
                                  "courseName": "CS 506",
                                  "priority": "medium",
                                  "dueAt": "2026-05-02T10:30",
                                  "reminderEnabled": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(12))
                .andExpect(jsonPath("$.title").value("Read chapter 6"))
                .andExpect(jsonPath("$.details").value("Updated notes"))
                .andExpect(jsonPath("$.courseName").value("CS 506"));
    }

    /**
     * Checks that PATCH /api/todos/{todoId}/complete returns 200 OK with the completed todo.
     */
    @Test
    void markCompleteReturnsUpdatedTodoWithCompletedStatus() throws Exception {
        when(todoService.markComplete(11L)).thenReturn(
                new TodoResponse(
                        11L,
                        "CS 506 project",
                        "Write final report",
                        "custom",
                        "completed",
                        "high",
                        "2026-05-01T23:59",
                        true,
                        51L,
                        "CS 506",
                        null
                )
        );

        mockMvc.perform(patch("/api/todos/11/complete"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(11))
                .andExpect(jsonPath("$.title").value("CS 506 project"))
                .andExpect(jsonPath("$.status").value("completed"))
                .andExpect(jsonPath("$.priority").value("high"))
                .andExpect(jsonPath("$.dueAt").value("2026-05-01T23:59"))
                .andExpect(jsonPath("$.courseId").value(51))
                .andExpect(jsonPath("$.courseName").value("CS 506"));
    }

    /**
     * Checks that PATCH /api/todos/{todoId}/complete returns 400 Bad Request when todo is not found.
     */
    @Test
    void markCompleteReturnsBadRequestWhenTodoIsNotFound() throws Exception {
        when(todoService.markComplete(999L))
                .thenThrow(new IllegalArgumentException("Todo not found"));

        mockMvc.perform(patch("/api/todos/999/complete"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value("error"))
                .andExpect(jsonPath("$.message").value("Todo not found"));
    }
}
