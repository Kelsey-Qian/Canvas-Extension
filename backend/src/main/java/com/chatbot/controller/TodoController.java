package com.chatbot.controller;

import com.chatbot.dto.TodoRequest;
import com.chatbot.dto.TodoResponse;
import com.chatbot.service.TodoService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes CRUD-style todo endpoints for the extension UI.
 */
@RestController
@RequestMapping("/api/todos")
@CrossOrigin(origins = "*")
public class TodoController {

    private final TodoService todoService;

    public TodoController(TodoService todoService) {
        this.todoService = todoService;
    }

    /**
     * Returns todos for the current default user.
     *
     * @return ordered todo list
     */
    @GetMapping
    public List<TodoResponse> getTodos() {
        return todoService.getTodos();
    }

    /**
     * Creates a new todo item from the request payload.
     *
     * @param request todo creation payload
     * @return created todo response
     */
    @PostMapping
    public TodoResponse createTodo(@RequestBody TodoRequest request) {
        return todoService.createTodo(request);
    }

    /**
     * Marks an existing todo as completed.
     *
     * @param todoId identifier of the todo to complete
     * @return updated todo response
     */
    @PatchMapping("/{todoId}/complete")
    public TodoResponse markComplete(@PathVariable Long todoId) {
        return todoService.markComplete(todoId);
    }
}
