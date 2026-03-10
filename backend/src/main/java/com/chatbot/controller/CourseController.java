package com.chatbot.controller;

import com.chatbot.dto.CourseResponse;
import com.chatbot.service.CourseService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class CourseController {

    private final CourseService courseService;

    public CourseController(CourseService courseService) {
        this.courseService = courseService;
    }

    @GetMapping("/courses")
    public List<CourseResponse> getMyCourses() {
        return courseService.getCourses();
    }

    @PostMapping("/courses/sync")
    public List<CourseResponse> syncCourses() {
        return courseService.syncCoursesFromCanvas();
    }
}