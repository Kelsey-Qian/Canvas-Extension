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

@RestController
@RequestMapping("/api/todos")
@CrossOrigin(origins = "*")
public class TodoController {

    private final TodoService todoService;

    public TodoController(TodoService todoService) {
        this.todoService = todoService;
    }

    @GetMapping
    public List<TodoResponse> getTodos() {
        return todoService.getTodos();
    }

    @PostMapping
    public TodoResponse createTodo(@RequestBody TodoRequest request) {
        return todoService.createTodo(request);
    }

    @PatchMapping("/{todoId}/complete")
    public TodoResponse markComplete(@PathVariable Long todoId) {
        return todoService.markComplete(todoId);
    }
}
