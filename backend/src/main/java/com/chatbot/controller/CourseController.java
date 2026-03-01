package com.chatbot.controller;

import com.chatbot.model.CanvasCourse;
import com.chatbot.service.CanvasService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*") // Preventing CORS errors (NOTE - CHANGE * TO FRONTEND DOMAIN ONCE SET UP - THIS IS FOR LOCAL DEV)
public class CourseController {

    private final CanvasService canvasService;

    public CourseController(CanvasService canvasService) {
        this.canvasService = canvasService;
    }

    // Mapping to local host course path
    @GetMapping("/courses")
    public List<CanvasCourse> getMyCourses() {
        return canvasService.getActiveCourses();
    }
}