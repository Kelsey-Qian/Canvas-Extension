package com.chatbot.service;

import com.chatbot.dto.CourseResponse;
import com.chatbot.entity.Course;
import com.chatbot.model.CanvasCourse;
import com.chatbot.repository.CourseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Manages locally cached course records and Canvas synchronization.
 */
@Service
public class CourseService {

    private final CourseRepository courseRepository;
    private final CanvasService canvasService;

    public CourseService(CourseRepository courseRepository, CanvasService canvasService) {
        this.courseRepository = courseRepository;
        this.canvasService = canvasService;
    }

    /**
     * Returns the locally cached courses ordered by name.
     *
     * @return course response payloads for the frontend
     */
    @Transactional(readOnly = true)
    public List<CourseResponse> getCourses() {
        return courseRepository.findAllByOrderByCourseNameAsc()
                .stream()
                .map(this::toResponse)
                .toList();
    }

    /**
     * Pulls active courses from Canvas and upserts them into the local cache.
     *
     * @return refreshed course list after synchronization
     */
    @Transactional
    public List<CourseResponse> syncCoursesFromCanvas() {
        List<CanvasCourse> remoteCourses = canvasService.getActiveCourses();
        for (CanvasCourse remoteCourse : remoteCourses) {
            Course course = courseRepository.findByCanvasCourseId(remoteCourse.id())
                    .orElseGet(Course::new);
            course.setCanvasCourseId(remoteCourse.id());
            course.setCourseName(remoteCourse.name());
            course.setCourseCode(remoteCourse.courseCode());
            course.setTermName("Canvas sync");
            course.setLastSynced(LocalDateTime.now());
            courseRepository.save(course);
        }
        return getCourses();
    }

    /**
     * Converts a persisted course entity into the API response shape.
     */
    public CourseResponse toResponse(Course course) {
        return new CourseResponse(
                course.getId(),
                course.getCanvasCourseId(),
                course.getCourseName(),
                course.getCourseCode(),
                course.getTermName()
        );
    }
}
