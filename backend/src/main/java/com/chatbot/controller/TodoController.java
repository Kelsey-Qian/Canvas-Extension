package com.chatbot.controller;

import com.chatbot.dto.TodoRequest;
import com.chatbot.dto.TodoResponse;
import com.chatbot.dto.CanvasTaskStatusRequest;
import com.chatbot.service.TodoService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpStatus;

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
     * Updates fields for an existing custom todo item.
     *
     * @param todoId identifier of the todo to update
     * @param request todo update payload
     * @return updated todo response
     */
    @PutMapping("/{todoId}")
    public TodoResponse updateTodo(@PathVariable Long todoId, @RequestBody TodoRequest request) {
        return todoService.updateTodo(todoId, request);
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

    /**
     * Marks an existing todo as incomplete (pending).
     *
     * @param todoId identifier of the todo to update
     * @return updated todo response
     */
    @PatchMapping("/{todoId}/incomplete")
    public TodoResponse markIncomplete(@PathVariable Long todoId) {
        return todoService.markIncomplete(todoId);
    }

    /**
     * Persists completion state for a Canvas-backed task.
     *
     * @param request Canvas task status payload
     * @return updated todo response
     */
    @PatchMapping("/canvas-status")
    public TodoResponse updateCanvasTaskStatus(@RequestBody CanvasTaskStatusRequest request) {
        return todoService.upsertCanvasTaskStatus(request);
    }

    /**
     * Deletes a todo item.
     *
     * @param todoId identifier of the todo to delete
     */
    @DeleteMapping("/{todoId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTodo(@PathVariable Long todoId) {
        todoService.deleteTodo(todoId);
    }
}
