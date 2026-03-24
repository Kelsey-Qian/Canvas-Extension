package com.chatbot.controller;

import com.chatbot.dto.CourseResponse;
import com.chatbot.service.CourseService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes course retrieval and Canvas synchronization endpoints.
 */
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class CourseController {

    private final CourseService courseService;

    public CourseController(CourseService courseService) {
        this.courseService = courseService;
    }

    /**
     * Returns cached courses ordered for UI display.
     *
     * @return list of locally stored course records
     */
    @GetMapping("/courses")
    public List<CourseResponse> getMyCourses() {
        return courseService.getCourses();
    }
    

    /**
     * Refreshes courses from Canvas and returns the updated local cache.
     *
     * @return synchronized course list
     */
    @PostMapping("/courses/sync")
    public List<CourseResponse> syncCourses() {
        return courseService.syncCoursesFromCanvas();
    }
}